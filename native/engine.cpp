// CPU inference for the Qwen2.5 0.5B child with the 32B-supervised spiking head.
// The build uses AVX2. Keep one incremental decoding cache per editor.
#define QUILL_BUILD
#include "engine.h"
#include <algorithm>
#include <array>
#include <cmath>
#include <condition_variable>
#include <cstdint>
#include <filesystem>
#include <fstream>
#include <functional>
#include <immintrin.h>
#include <mutex>
#include <numeric>
#include <stdexcept>
#include <string>
#include <thread>
#include <unordered_map>
#include <vector>

namespace {
using namespace std;
constexpr int D=896, F=4864, KV=128, V=151936, T=64, L=24;
template<size_t N> using Vec = array<float,N>;
using Hidden=Vec<D>;
using Byte=int8_t;

void check(bool ok) {
    if (!ok) throw runtime_error("Invalid English model");
}
struct Reader {
    ifstream file;
    explicit Reader(const wchar_t* path): file(filesystem::path(path),ios::binary) {
        file.exceptions(ios::failbit|ios::badbit);
        char magic[8];
        file.read(magic,8);
        check(string(magic,8)=="QSTP0100");
    }
    template<class A> void get(A& array) {
        file.read(reinterpret_cast<char*>(array.data()),array.size()*sizeof(array[0]));
    }
    int number() {
        int i=0;
        file.read(reinterpret_cast<char*>(&i),4);
        return i;
    }
};

// Persistent workers avoid starting threads for every projection.
class Pool {
    vector<thread> threads;
    mutex lock;
    condition_variable wake, done;
    function<void(int,int)> task;
    size_t epoch=0;
    int busy=0;
    bool stop=false;
    const int count=clamp(int(thread::hardware_concurrency()/2),1,8);
    void worker(int i) {
        size_t seen=0;
        unique_lock<mutex> guard(lock);
        for (;;) {
            wake.wait(guard,[&]{return stop || seen!=epoch;});
            if (stop) return;
            seen=epoch;
            guard.unlock();
            task(i,count);
            guard.lock();
            if (--busy==0) done.notify_one();
        }
    }
    void finish() {
        { lock_guard<mutex> guard(lock); stop=true; }
        wake.notify_all();
        for (auto& t:threads) t.join();
    }
public:
    Pool() {
        try {
            for(int i=1;i<count;++i) threads.emplace_back([this,i]{worker(i);});
        } catch(...) {finish(); throw;}
    }
    ~Pool(){ finish(); }
    template<class Fn> void run(Fn fn) {
        {
            lock_guard<mutex> guard(lock);
            task=fn;
            busy=count-1;
            ++epoch;
        }
        wake.notify_all();
        fn(0,count);
        unique_lock<mutex> guard(lock);
        done.wait(guard,[&]{return busy==0;});
    }
};

template<size_t N> struct Quantized {
    array<Byte,N> bytes;
    float scale;
    explicit Quantized(const Vec<N>& x) {
        float peak=1e-12f;
        for(float a:x) peak=max(peak,abs(a));
        scale=peak/127.f;
        for(int i=0;i<N;++i) bytes[i]=Byte(nearbyintf(x[i]/scale));
    }
};

struct Matrix {
    int rows,cols;
    vector<float> scale;
    vector<Byte> data;
    void read(Reader& r,int n,int m) {
        rows=n; cols=m;
        scale.resize(n); data.resize(n*m);
        r.get(scale); r.get(data);
    }
    const Byte* row(int i) const {return data.data()+i*cols;}
    template<size_t N>
    void apply(const Quantized<N>& x,float* y,int slot,int count,const float* bias=nullptr) const {
        static_assert(N%32==0);
        for(int i=rows*slot/count;i<rows*(slot+1)/count;++i) {
            __m256i sum=_mm256_setzero_si256();
            const auto* p=row(i);
            for(int j=0;j<N;j+=32) {
                __m256i a=_mm256_loadu_si256(reinterpret_cast<const __m256i*>(x.bytes.data()+j));
                __m256i b=_mm256_loadu_si256(reinterpret_cast<const __m256i*>(p+j));
                // Both tensors are in [-127,127], so each pair fits a signed short.
                __m256i ab=_mm256_maddubs_epi16(_mm256_abs_epi8(a),_mm256_sign_epi8(b,a));
                sum=_mm256_add_epi32(sum,_mm256_madd_epi16(ab,_mm256_set1_epi16(1)));
            }
            __m128i s=_mm_add_epi32(_mm256_castsi256_si128(sum),_mm256_extracti128_si256(sum,1));
            s=_mm_hadd_epi32(s,s);
            y[i]=float(_mm_cvtsi128_si32(_mm_hadd_epi32(s,s)))*x.scale*scale[i]+(bias?bias[i]:0.f);
        }
    }
    Hidden embedding(int id) const {
        Hidden out;
        for(int i=0;i<D;++i) out[i]=float(row(id)[i])*scale[id];
        return out;
    }
};

Hidden norm(const Hidden& x,const Hidden& weight) {
    float k=1.f/sqrtf(inner_product(x.begin(),x.end(),x.begin(),0.f)/D+1e-6f);
    Hidden out;
    for(int i=0;i<D;++i) out[i]=x[i]*k*weight[i];
    return out;
}

struct Rotary {
    Vec<32> cs,sn;
    explicit Rotary(int pos) {
        for(int j=0;j<32;++j) {
            float a=pos*powf(1000000.f,-j/32.f);
            cs[j]=cosf(a); sn[j]=sinf(a);
        }
    }
    template<size_t N> void rotate(Vec<N>& v) const {
        for(int i=0;i<N;i+=64) for(int j=0;j<32;++j) {
            float a=v[i+j], b=v[i+j+32];
            v[i+j]=a*cs[j]-b*sn[j];
            v[i+j+32]=a*sn[j]+b*cs[j];
        }
    }
};

struct Layer {
    Matrix q,k,v,o,gate,up,down;
    Hidden before,after,qBias;
    Vec<KV> kBias,vBias;
    array<Vec<KV>,T> keys,values;
    void read(Reader& r) {
        r.get(before);
        q.read(r,D,D); r.get(qBias);
        k.read(r,KV,D); r.get(kBias);
        v.read(r,KV,D); r.get(vBias);
        o.read(r,D,D); r.get(after);
        gate.read(r,F,D); up.read(r,F,D); down.read(r,D,F);
    }
    void step(Hidden& x,int pos,const Rotary& rot,Pool& pool) {
        Hidden query,context{},delta;
        Quantized<D> a(norm(x,before));
        pool.run([&](int i,int n) {
            q.apply(a,query.data(),i,n,qBias.data());
            k.apply(a,keys[pos].data(),i,n,kBias.data());
            v.apply(a,values[pos].data(),i,n,vBias.data());
        });
        rot.rotate(query); rot.rotate(keys[pos]);
        for(int h=0;h<14;++h) {
            int kv=(h/7)*64;
            Vec<T> logits;
            float peak=-1e30f;
            for(int t=0;t<=pos;++t) {
                logits[t]=inner_product(query.data()+64*h,query.data()+64*(h+1),keys[t].data()+kv,0.f)*.125f;
                peak=max(peak,logits[t]);
            }
            float sum=0;
            for(int t=0;t<=pos;++t) sum+=(logits[t]=expf(logits[t]-peak));
            for(int t=0;t<=pos;++t) {
                float w=logits[t]/sum;
                for(int j=0;j<64;++j) context[h*64+j]+=w*values[t][kv+j];
            }
        }
        Quantized<D> attended(context);
        pool.run([&](int i,int n){o.apply(attended,delta.data(),i,n);});
        for(int j=0;j<D;++j) x[j]+=delta[j];
        Quantized<D> b(norm(x,after));
        Vec<F> first,second;
        pool.run([&](int i,int n){
            gate.apply(b,first.data(),i,n);
            up.apply(b,second.data(),i,n);
            for(int j=F*i/n;j<F*(i+1)/n;++j)
                first[j]=first[j]*second[j]/(1+expf(-first[j]));
        });
        Quantized<F> activated(first);
        pool.run([&](int i,int n){down.apply(activated,delta.data(),i,n);});
        for(int j=0;j<D;++j) x[j]+=delta[j];
    }
};

struct Frame {
    Hidden taps[3],x,drive,membrane,pulse;
};
struct Readout {
    array<int,D> cell;
    array<int,4*D> links;
    Hidden mean,sd;
    Vec<104> scales,coeff;
    Vec<1> strength;
    void read(Reader& r) {
        r.get(cell); r.get(links); r.get(mean); r.get(sd);
        r.get(scales); r.get(coeff); r.get(strength);
        for(auto i:cell) check(i>=0 && i<28);
        for(auto i:links) check(i>=-1 && i<D);
    }
    void fire(Frame& cur,const Frame* prev) const {
        Hidden z;
        for(int i=0;i<D;++i) z[i]=clamp((cur.x[i]-mean[i])/sd[i],-4.f,4.f);
        for(int i=0;i<D;++i) {
            float sum=0,total=0;
            for(int j=0;j<4;++j) {
                int id=links[4*i+j];
                if(id<0) continue;
                float dif=z[id]-z[i], w=1.f/(1+dif*dif);
                sum+=dif*w; total+=w;
            }
            float u=cur.drive[i]=z[i]+.5f*sum/max(1e-6f,total);
            if(prev && abs(cur.drive[i]-prev->drive[i])<=1) u+=.75f*prev->membrane[i];
            cur.pulse[i]=abs(u)>=.8f ? copysignf(1.f,u) : 0.f;
            cur.membrane[i]=cur.pulse[i] ? 0.f : u;
        }
    }
    // Same 20 context and 84 spatial features as the trained spike head.
    float correction(const Matrix& head,const Frame& f,const vector<int>& ids,
                     int top,int id,float gap,float difficulty) const {
        Vec<104> features{};
        features[0]=gap;
        features[1]=gap*difficulty;
        Hidden best=head.embedding(top), other=head.embedding(id);
        for(int i=0;i<D;++i) {
            float diff=other[i]-best[i], evidence=f.x[i]*diff;
            for(int t=0;t<3;++t) features[2+t]+=f.taps[t][i]*diff;
            int c=cell[i];
            features[20+c]+=evidence;
            features[48+c]+=evidence*f.pulse[i];
            features[76+c]+=diff*sd[i]*f.pulse[i];
        }
        auto contextual=[&](int token,const Hidden& vec,float sign) {
            float count=0,recent=0,bigram=0;
            for(size_t j=0;j<ids.size();++j) if(ids[j]==token) {
                count++;
                recent+=expf(-float(ids.size()-1-j)/12.f);
                if(j && ids[j-1]==ids.back()) bigram++;
            }
            features[5]+=sign*log1pf(count);
            features[6]+=sign*log1pf(recent);
            features[7]+=sign*log1pf(bigram);
            features[8]+=sign*(ids.back()==token);
            features[9]+=sign*sqrtf(inner_product(vec.begin(),vec.end(),vec.begin(),0.f));
            features[10]+=sign*log1pf(float(token));
        };
        contextual(id,other,1);
        contextual(top,best,-1);
        for(int i=2;i<11;++i) features[9+i]=features[i]*difficulty;
        float delta=0;
        for(int j=0;j<104;++j) delta+=clamp(features[j]/scales[j],-6.f,6.f)*coeff[j];
        return strength[0]*delta;
    }
};
struct Tokenizer {
    array<int,28> alphabet;
    unordered_map<uint64_t,pair<int,int>> merges;
    vector<int> words;
    vector<string> text=vector<string>(V);
    string list;
    static uint64_t key(int a,int b) {return (uint64_t(a)<<32)|unsigned(b);}
    void read(Reader& r) {
        int n=r.number();
        check(n>0 && n<V);
        for(int j=0;j<n;++j) {
            int id=r.number(),len=r.file.get();
            check(id>=0 && id<V && len>0 && len<=45);
            words.push_back(id);
            text[id].resize(len);
            r.get(text[id]);
            check(text[id].find_first_not_of("abcdefghijklmnopqrstuvwxyz")==string::npos);
            list+=text[id]+' ';
        }
        r.get(alphabet);
        for(int id:alphabet) check(id>=0 && id<V);
        n=r.number();
        check(n>0 && n<V);
        for(int i=0;i<n;++i) {
            int a=r.number(),b=r.number(),ab=r.number();
            check(ab>=0 && ab<V);
            merges[key(a,b)]={i,ab};
        }
    }
    vector<int> encode(string input) const {
        if(input.size()>1024) input.erase(0,input.size()-1024);
        vector<int> ids;
        size_t at=0;
        auto letter=[](unsigned char c){return (c>='A' && c<='Z') || (c>='a' && c<='z');};
        while(at<input.size()) {
            while(at<input.size() && !letter(input[at])) ++at;
            if(at==input.size()) break;
            vector<int> part;
            if(!ids.empty()) part.push_back(alphabet[0]);
            while(at<input.size() && (letter(input[at]) || input[at]=='\'')) {
                char ch=input[at++];
                if(part.size()<64) part.push_back(alphabet[ch=='\'' ? 1 : 2+(ch|32)-'a']);
            }
            for(;;) {
                int best=V, next=-1;
                size_t pos=0;
                for(size_t i=1;i<part.size();++i) {
                    auto it=merges.find(key(part[i-1],part[i]));
                    if(it!=merges.end() && it->second.first<best) {
                        best=it->second.first; next=it->second.second; pos=i;
                    }
                }
                if(!pos) break;
                part[pos-1]=next; part.erase(part.begin()+pos);
            }
            ids.insert(ids.end(),part.begin(),part.end());
        }
        // Drop older text in blocks so extending a long draft usually reuses its cache.
        if(ids.size()>T) ids.erase(ids.begin(),ids.begin()+((ids.size()-T+31)/32)*32);
        return ids;
    }
};

struct Engine {
    Pool pool;
    Matrix head;
    Tokenizer tok;
    array<Layer,L> layer;
    Hidden finalNorm;
    Readout readout;
    array<Frame,T> frames;
    vector<int> previous;
    vector<float> logits=vector<float>(V);
    string result;
    explicit Engine(const wchar_t* path) {
        Reader r(path);
        tok.read(r);
        head.read(r,V,D);
        for(auto& l:layer) l.read(r);
        r.get(finalNorm);
        readout.read(r);
        check(r.file.peek()==EOF);
    }
    const char* predict(const char* context) {
        auto ids=tok.encode(context);
        if(ids.empty()) {
            previous.clear();
            return "";
        }
        if(ids==previous) return result.c_str();
        size_t start=0;
        while(start<min(previous.size(),ids.size()) && previous[start]==ids[start]) ++start;
        previous.clear();
        for(int t=int(start);t<int(ids.size());++t) {
            Hidden x=head.embedding(ids[t]);
            Rotary rot(t);
            auto& f=frames[t];
            for(int j=0;j<L;++j) {
                layer[j].step(x,t,rot,pool);
                if(j==11 || j==17 || j==21) f.taps[j==11?0:j==17?1:2]=norm(x,finalNorm);
            }
            f.x=norm(x,finalNorm);
            readout.fire(f,t ? &frames[t-1] : nullptr);
        }
        auto& last=frames[ids.size()-1];
        Quantized<D> q(last.x);
        pool.run([&](int i,int n){head.apply(q,logits.data(),i,n);});
        vector<int> all(V);
        iota(all.begin(),all.end(),0);
        auto higher=[&](int a,int b){return logits[a]>logits[b] || (logits[a]==logits[b] && a<b);};
        partial_sort(all.begin(),all.begin()+16,all.end(),higher);
        int top=all.front();
        float peak=logits[top],mass=0;
        for(float l:logits) mass+=expf(l-peak);
        float difficulty=min(6.f,logf(mass));
        for(int i=1;i<16;++i) {
            int id=all[i];
            logits[id]+=readout.correction(head,last,ids,top,id,logits[id]-peak,difficulty);
        }
        auto ranked=tok.words;
        int count=min(512,int(ranked.size()));
        partial_sort(ranked.begin(),ranked.begin()+count,ranked.end(),higher);
        result.clear();
        for(int i=0;i<count;++i) result+=tok.text[ranked[i]]+' ';
        previous=move(ids);
        return result.c_str();
    }
};
}

void* qs_open(const wchar_t* path) {
    try {return new Engine(path);} catch(...) {return nullptr;}
}
const char* qs_words(void* handle) {return static_cast<Engine*>(handle)->tok.list.c_str();}
const char* qs_predict(void* handle,const char* context) {
    try {return static_cast<Engine*>(handle)->predict(context);} catch(...) {return nullptr;}
}
void qs_close(void* handle) {delete static_cast<Engine*>(handle);}
