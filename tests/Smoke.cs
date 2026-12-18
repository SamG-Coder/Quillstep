using System;
using System.IO;
using System.Threading.Tasks;
using Microsoft.Web.WebView2.Core;

sealed partial class Editor {
    async Task<string> JS(string script) {return await web.CoreWebView2.ExecuteScriptAsync(script);}
    async Task Expect(string condition) {
        for(int i=0;i<125;i++){
            if(await JS("Boolean("+condition+")")=="true") return;
            await Task.Delay(80);
        }
        throw new Exception("Timed out: "+condition+" "+await JS("document.body.innerText.slice(0,900)"));
    }
    async Task Preview(string file) {
        await Task.Delay(180);
        using(var stream=File.Create(file))
            await web.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,stream);
    }
    async Task Smoke() {
        Exception failure=null;
        try {
            await Expect("document.querySelector('#choices button') && document.querySelector('#saveStatus').innerText.includes('Saved')");
            await Preview("editor.png");
            await Expect("choices[0]==='station'");
            await JS("field.dispatchEvent(new KeyboardEvent('keydown',{key:'Tab',bubbles:true}))");
            await Expect("field.value.endsWith('station ')");
            await JS("$('new').click();$('title').value='A test draft';$('title').dispatchEvent(new Event('input'));field.focus();field.value='thank you for your ';field.dispatchEvent(new Event('input'))");
            await Expect("choices.includes('help')");
            await JS("$('settings').click();$('learning').click();$('done').click();accept(0)");
            await Expect("state.memory.length===1 && state.memory[0].fires===1");
            await JS("$('vocabulary').click();$('term').value='Quillstep';$('add').requestSubmit();$('close').click();field.focus();field.value='Meet Quill';field.dispatchEvent(new Event('input'))");
            await Expect("choices[0]==='Quillstep'");
            await JS("accept(0);flush()");
            await Expect("draft().text==='Meet Quillstep ' && $('saveStatus').innerText.includes('Saved')");
            await Task.Delay(350);
            var local=store.Load();
            if(!local.Contains("Meet Quillstep ") || !local.Contains("A test draft")) throw new Exception("Incomplete saved draft");
            await JS("$('settings').click();$('dark').click();$('manage').click();$('category').value='memory';$('category').onchange()");
            await Preview("vocabulary.png");
            await JS("$('clearList').click();$('confirm').click();$('close').click()");
            await Expect("!state.memory.length && state.custom.length===1");
            await JS("$('query').value='weekend';$('query').dispatchEvent(new Event('input'));$('drafts').firstChild.click()");
            await Expect("field.value.endsWith('station ')");
            await JS("$('more').click();$('delete').click();$('confirm').click()");
            await Expect("state.drafts.length===2 && draft().title==='A test draft'");
            File.WriteAllText("smoke.log","PASS");
        } catch(Exception e) {failure=e;}
        if (failure!=null) {
            await Preview("failure.png");
            throw new Exception("Desktop smoke test failed",failure);
        }
        allowed=true; Close();
    }
}
