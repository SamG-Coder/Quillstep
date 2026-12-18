using System;
using System.IO;
using System.Text;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using System.Drawing;
using System.Windows.Forms;
using System.Web.Script.Serialization;
using System.Security.Cryptography;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: AssemblyTitle("Quillstep")]
[assembly: AssemblyVersion("1.0.0.0")]
[assembly: AssemblyProduct("Quillstep")]
[assembly: AssemblyCopyright("Copyright 2026 SamG-Coder")]

sealed class Storage {
    private readonly string path;
    public Storage(string folder) {
        Directory.CreateDirectory(folder);
        path=Path.Combine(folder,"workspace.dat");
    }
    public string Load() {
        if (!File.Exists(path)) return null;
        byte[] data=ProtectedData.Unprotect(File.ReadAllBytes(path),null,DataProtectionScope.CurrentUser);
        return Encoding.UTF8.GetString(data);
    }
    public void Save(string json) {
        if (json==null || json.Length>16000000) throw new InvalidDataException("Workspace too large");
        byte[] data=ProtectedData.Protect(Encoding.UTF8.GetBytes(json),null,DataProtectionScope.CurrentUser);
        string temp=path+".new";
        using (var file=new FileStream(temp,FileMode.Create,FileAccess.Write,FileShare.None)) {
            file.Write(data,0,data.Length);
            file.Flush(true);
        }
        if (File.Exists(path)) File.Replace(temp,path,null);
        else File.Move(temp,path);
    }
}

sealed class Predictor : IDisposable {
    [DllImport("QuillstepCore.dll",CharSet=CharSet.Unicode,ExactSpelling=true)]
    static extern IntPtr qs_open(string path);
    [DllImport("QuillstepCore.dll")] static extern IntPtr qs_predict(IntPtr engine,string input);
    [DllImport("QuillstepCore.dll")] static extern IntPtr qs_words(IntPtr engine);
    [DllImport("QuillstepCore.dll")] static extern void qs_close(IntPtr engine);
    [DllImport("kernel32.dll")] static extern bool IsProcessorFeaturePresent(uint feature);
    const string Hash="2940f5dbf6c778ce73adbc5038c1e54bcef527224492ee5979abe6b8e1ec4e1b";
    readonly object gate=new object();
    readonly Action<object> send;
    Message next;
    bool stopping;
    public Predictor(Action<object> callback) {
        send=callback;
        new Thread(Loop){IsBackground=true,Name="Local suggestions"}.Start();
    }
    public void Request(Message msg) {
        lock(gate){next=msg; Monitor.Pulse(gate);}
    }
    public void Dispose() {
        lock(gate){stopping=true; Monitor.Pulse(gate);}
    }
    void Loop() {
        IntPtr engine=IntPtr.Zero;
        try {
            if(!IsProcessorFeaturePresent(40)) throw new PlatformNotSupportedException("AVX2 required");
            string path=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"English.qsmodel");
            using(var file=File.OpenRead(path))
            using(var sha=SHA256.Create()) {
                if(BitConverter.ToString(sha.ComputeHash(file)).Replace("-","").ToLowerInvariant()!=Hash)
                    throw new InvalidDataException();
            }
            engine=qs_open(path);
            if(engine==IntPtr.Zero) throw new InvalidDataException();
            send(new {kind="ready",words=Marshal.PtrToStringAnsi(qs_words(engine))});
            for(;;) {
                Message msg;
                lock(gate) {
                    while(!stopping && next==null) Monitor.Wait(gate);
                    if(stopping) return;
                    msg=next; next=null;
                }
                string words=Marshal.PtrToStringAnsi(qs_predict(engine,msg.text));
                if(words==null) throw new InvalidDataException();
                send(new {kind="prediction",id=msg.id,words=words});
            }
        } catch(Exception) {send(new {kind="offlineError"});}
        finally {if(engine!=IntPtr.Zero) qs_close(engine);}
    }
}

public class Message {
    public string kind;
    public int id;
    public string text;
    public string title;
}

sealed partial class Editor : Form {
    readonly WebView2 web=new WebView2();
    readonly JavaScriptSerializer json=new JavaScriptSerializer{MaxJsonLength=40000000};
    readonly string folder;
    readonly Storage store;
    Predictor engine;
    bool booted,closing,allowed;
    readonly System.Windows.Forms.Timer timeout=new System.Windows.Forms.Timer{Interval=5000};
    public Editor(string location) {
        folder=location;
        store=new Storage(folder);
        Text="Quillstep";
        Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        BackColor=Color.White;
        float scale;
        using(var g=CreateGraphics()) scale=g.DpiX/96f;
        Rectangle screen=Screen.FromPoint(Cursor.Position).WorkingArea;
        MinimumSize=new Size(Math.Min(screen.Width,(int)(720*scale)),Math.Min(screen.Height,(int)(580*scale)));
        Size=new Size(Math.Min(screen.Width,(int)(1220*scale)),Math.Min(screen.Height,(int)(866*scale)));
        StartPosition=FormStartPosition.CenterScreen;
        web.Dock=DockStyle.Fill; Controls.Add(web);
        Shown+=Start;
        FormClosing+=HandleClosing;
        FormClosed+=delegate { timeout.Dispose(); if(engine!=null) engine.Dispose(); };
        timeout.Tick+=delegate { AskToDiscard(); };
    }
    static string Resource(string name) {
        using(var stream=Assembly.GetExecutingAssembly().GetManifestResourceStream(name))
        using(var reader=new StreamReader(stream,Encoding.UTF8)) return reader.ReadToEnd();
    }
    async void Start(object sender,EventArgs args) {
        try {
            var env=await CoreWebView2Environment.CreateAsync(null,Path.Combine(folder,"WebView"));
            await web.EnsureCoreWebView2Async(env);
            var w=web.CoreWebView2;
            w.Settings.AreDevToolsEnabled=false;
            w.Settings.AreBrowserAcceleratorKeysEnabled=false;
            w.Settings.IsGeneralAutofillEnabled=false;
            w.Settings.IsPasswordAutosaveEnabled=false;
            w.Settings.IsStatusBarEnabled=false;
            w.Settings.AreHostObjectsAllowed=false;
            w.Settings.AreDefaultContextMenusEnabled=false;
            w.Settings.IsZoomControlEnabled=false;
            w.PermissionRequested+=delegate(object s,CoreWebView2PermissionRequestedEventArgs e){
                e.State=CoreWebView2PermissionState.Deny;
            };
            w.NewWindowRequested+=delegate(object s,CoreWebView2NewWindowRequestedEventArgs e){e.Handled=true;};
            w.DownloadStarting+=delegate(object s,CoreWebView2DownloadStartingEventArgs e){e.Cancel=true;};
            bool firstPage=true;
            w.NavigationStarting+=delegate(object s,CoreWebView2NavigationStartingEventArgs e){
                if(!firstPage || booted || (e.Uri!="about:blank" && !e.Uri.StartsWith("data:text/html",StringComparison.Ordinal))) e.Cancel=true;
                firstPage=false;
            };
            w.WebMessageReceived+=Received;
            web.AllowExternalDrop=false;
            w.NavigateToString(Resource("index.html").Replace("/*CSS*/",Resource("style.css")).Replace("/*MARK*/",Resource("mark.svg"))
                .Replace("/*LOGIC*/",Resource("logic.js")).Replace("/*ART*/",Resource("landscape.js")).Replace("/*UI*/",Resource("editor.js")));
            web.Focus();
#if SMOKE
            await Smoke();
#endif
        } catch(Exception e) {
#if SMOKE
            File.WriteAllText("smoke.log",e.ToString()); Environment.ExitCode=1;
#else
            MessageBox.Show("Quillstep needs Microsoft Edge WebView2 Runtime and a writable local profile.\n\n"+e.Message,
                            "Unable to start Quillstep");
#endif
            allowed=true; Close();
        }
    }
    void Send(object message) {
        if(IsDisposed || !IsHandleCreated) return;
        if(InvokeRequired) {
            try {BeginInvoke(new Action<object>(Send),message);} catch(InvalidOperationException) {}
            return;
        }
        web.CoreWebView2.PostWebMessageAsJson(json.Serialize(message));
    }
    void Received(object sender,CoreWebView2WebMessageReceivedEventArgs e) {
        var msg=json.Deserialize<Message>(e.WebMessageAsJson);
        try {
            switch(msg.kind) {
                case "start":
                    if(booted) return;
                    string text=store.Load();
                    booted=true;
                    Send(new {kind="start",text=text});
                    engine=new Predictor(Send);
                    break;
                case "predict":
                    if(engine!=null && msg.text!=null && msg.text.Length<=1024) engine.Request(msg);
                    break;
                case "save":
                case "finish":
                    store.Save(msg.text);
                    Send(new {kind="saved",id=msg.id});
                    if(closing && msg.kind=="finish") {
                        allowed=true; timeout.Stop(); BeginInvoke(new Action(Close));
                    }
                    break;
                case "copy":
                    if(!string.IsNullOrEmpty(msg.text)) Clipboard.SetText(msg.text);
                    Send(new {kind="toast",text="Copied to clipboard"});
                    break;
                case "export":
                    using(var dlg=new SaveFileDialog{Filter="Plain text (*.txt)|*.txt",DefaultExt="txt",
                              FileName=SafeName(msg.title),Title="Export draft"}) {
                        if(dlg.ShowDialog(this)!=DialogResult.OK) return;
                        File.WriteAllText(dlg.FileName,msg.text,new UTF8Encoding(false));
                        Send(new {kind="toast",text="Draft exported"});
                    }
                    break;
                case "import":
                    using(var dlg=new OpenFileDialog{Filter="Text files (*.txt)|*.txt",Title="Open as a new draft"}) {
                        if(dlg.ShowDialog(this)!=DialogResult.OK) return;
                        if(new FileInfo(dlg.FileName).Length>512000) throw new InvalidDataException();
                        Send(new {kind="import",title=Path.GetFileNameWithoutExtension(dlg.FileName),
                                  text=File.ReadAllText(dlg.FileName,new UTF8Encoding(false,true))});
                    }
                    break;
            }
        } catch(Exception) {
            if(msg.kind=="start") {
                MessageBox.Show("Could not open the local workspace. The file has been preserved at "+folder,"Quillstep");
                allowed=true; BeginInvoke(new Action(Close));
            } else if(msg.kind=="save" || msg.kind=="finish") {
                Send(new {kind="saveError"});
                if(closing) AskToDiscard();
            } else Send(new {kind="toast",text=msg.kind=="import" ?
                "Choose a UTF-8 .txt file under 500 KB." : "Action failed. Please try again."});
        }
    }
    static string SafeName(string title) {
        string name=String.IsNullOrWhiteSpace(title) ? "Draft" : title.Trim();
        foreach(char ch in Path.GetInvalidFileNameChars()) name=name.Replace(ch,'-');
        return name.Substring(0,Math.Min(name.Length,100))+".txt";
    }
    void HandleClosing(object sender,FormClosingEventArgs e) {
        if(allowed || !booted) return;
        e.Cancel=true;
        if(closing) return;
        closing=true;
        timeout.Start();
        Send(new {kind="closing"});
    }
    void AskToDiscard() {
        timeout.Stop(); closing=false;
        if(MessageBox.Show("Quillstep could not confirm a save. Close and lose unsaved changes?",
            "Save failed",MessageBoxButtons.YesNo,MessageBoxIcon.Warning,MessageBoxDefaultButton.Button2)==DialogResult.Yes) {
            allowed=true; BeginInvoke(new Action(Close));
        }
    }
}

static class Program {
    [STAThread]
    static void Main() {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        bool first;
        using(var mutex=new Mutex(true,@"Local\Quillstep.Desktop.v1",out first)) {
            if(!first) {
                MessageBox.Show("Quillstep is already running. Switch to its window to continue writing.","Quillstep");
                return;
            }
            string data=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Quillstep");
#if SMOKE
            data=Path.Combine(Path.GetTempPath(),"Quillstep-"+Guid.NewGuid().ToString());
#endif
            try { Application.Run(new Editor(data)); }
            catch(Exception e) {MessageBox.Show(e.Message,"Quillstep");}
            GC.KeepAlive(mutex);
        }
    }
}
