using System;
using System.IO;
using System.Drawing;
using System.Windows.Forms;
using System.Collections.Generic;
using Timer=System.Windows.Forms.Timer;
partial class Bar{
 void BeginTest(){
  var log=Path.Combine(store,"bar-test.txt");
  File.WriteAllText(log,"QuickBar Windows UI Automation\n");
  Action<string> note=s=>File.AppendAllText(log,s+"\n");
  var timer=new Timer{Interval=470};var steps=new Queue<Action>();
  const string pstack="--mode pstack",recall=pstack+" /pstack:recall";
  const string full="--mode ponytail --level full",reflect=full+" /pstack:reflect";
  Host target=host;
  Action<string> checkDraft=body=>{
   if(target==null||host!=target||!Visible||Host.Window()!=target.hwnd||!target.Refresh())
    throw new Exception("composer changed or not foreground");
   string expected=body==""?"":Host.Lead+body+Host.Tail;
   // UI Automation can report a trailing line break even on an empty composer.
   string actual=target.text.DocumentRange.GetText(expected.Length+3);
   if(notice!=""||prefix!=expected||(expected==""?!target.Empty():actual.TrimEnd('\r','\n')!=expected))
    throw new Exception("draft verification failed "+notice);
   string active=mode==null?"":mode.name;
   bool ponytail=body==full||body==reflect;
   if(off||active!=(body==""?"":ponytail?"ponytail":"pstack")||level!=(ponytail?"full":""))
    throw new Exception("unexpected active mode "+active+" "+level);
  };
  Action<string,string,string> panel=(expected,flow,group)=>{
   if(open!=expected||(flow!=null&&(shown==null||shown.name!=flow))||(group!=null&&tab!=group))
    throw new Exception("unexpected panel "+open+" "+(shown==null?"":shown.name)+" "+tab);
  };
  Action<string,string> press=(key,body)=>{
   Refresh();var b=hits.Find(h=>h.key==key);
   if(b==null||b.a==null)throw new Exception("missing "+key+" "+String.Join(",",hits.ConvertAll(x=>x.key)));
   checkDraft(body);
   OnMouseDown(new MouseEventArgs(MouseButtons.Left,1,b.r.X+4,b.r.Y+5,0));note("click "+key);
  };
  Action<string,string> snap=(name,body)=>{
   checkDraft(body);
   var box=host.bounds;
   using(var bmp=new Bitmap(Width,box.Bottom-Top))
   using(var g=Graphics.FromImage(bmp)){
    g.CopyFromScreen(Left,Top,0,0,bmp.Size);bmp.Save(Path.Combine(store,name+".png"));
   }
   note(name+" "+Bounds+" editor "+box);
  };
  steps.Enqueue(()=>{panel("",null,null);press("list","");});
  steps.Enqueue(()=>{panel("list",null,null);press("mode:pstack","");});
  steps.Enqueue(()=>{panel("all","pstack",null);press("upper","");});
  steps.Enqueue(()=>{panel("all","pstack",null);press("tab:Ask",pstack);});
  steps.Enqueue(()=>{panel("all","pstack","Ask");press("tool:/pstack:recall",pstack);});
  steps.Enqueue(()=>{panel("all","pstack","Ask");snap("bar-recall",recall);press("tool:/pstack:recall",recall);});
  steps.Enqueue(()=>{panel("all","pstack","Ask");press("list",pstack);});
  steps.Enqueue(()=>{panel("list",null,null);press("mode:ponytail",pstack);});
  steps.Enqueue(()=>{panel("all","ponytail",null);press("upperfull",pstack);});
  steps.Enqueue(()=>{panel("all","ponytail",null);press("flow:pstack",full);});
  steps.Enqueue(()=>{panel("all","pstack",null);press("tab:Evolve",full);});
  steps.Enqueue(()=>{panel("all","pstack","Evolve");snap("bar-evolve",full);press("tool:/pstack:reflect",full);});
  steps.Enqueue(()=>{panel("all","pstack","Evolve");press("tool:/pstack:reflect",reflect);});
  steps.Enqueue(()=>{panel("all","pstack","Evolve");press("lowerfull",full);});
  steps.Enqueue(()=>{panel("all","pstack","Evolve");press("all","");});
  steps.Enqueue(()=>{panel("",null,null);snap("bar-closed","");note("PASS. Draft restored. No Enter.");});
  int attempts=0;
  timer.Tick+=(s,e)=>{
   timer.Stop();
   try{
    if(target==null){
     if(!Visible||host==null||Host.Window()!=host.hwnd){
      if(++attempts>80)throw new Exception("no foreground composer");
      timer.Start();return;
     }
     target=host;
    }
    steps.Dequeue()();
    if(steps.Count==0)Application.Exit();else timer.Start();
   }catch(Exception ex){note("FAIL "+ex.Message);Application.Exit();}
  };timer.Start();
 }
}
