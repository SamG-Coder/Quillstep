#include "engine.h"
#include <windows.h>
#include <filesystem>
#include <iostream>
#include <sstream>
#include <string>

int main() {
    if(!IsProcessorFeaturePresent(40)) {
        std::cerr<<"An AVX2 processor is required.\n"; return 1;
    }
    wchar_t path[32768];
    GetModuleFileNameW(nullptr,path,32768);
    auto model=std::filesystem::path(path).parent_path()/"English.qsmodel";
    void* engine=qs_open(model.c_str());
    if(!engine) {
        std::cerr<<"Cannot load English.qsmodel\n";
        return 1;
    }
    std::string line;
    while(std::getline(std::cin,line)) {
        auto result=qs_predict(engine,line.c_str());
        if(!result) return 2;
        std::istringstream in(result);
        std::string word;
        std::cout<<"[";
        for(int j=0;j<3 && in>>word;++j)
            std::cout<<(j?",":"")<<"\""<<word<<"\"";
        std::cout<<"]"<<std::endl;
    }
    qs_close(engine);
}
