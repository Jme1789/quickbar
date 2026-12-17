using System;
using System.IO;
using System.Drawing;
using System.Windows.Forms;
using System.Linq;

// 用真实的 WinForms 面板和工具清单，只有草稿在内存中。测试不会移动鼠标、抢焦点或写入聊天。
partial class Bar {
 sealed class Scratch : Host {
  public string draft="";
  public int writes;
  public override bool Replace(string old,string next){
   if(old!=draft)throw new Exception("stale prefix");
   draft=next;writes++;return true;
  }
 }
 void CheckRender(string output=null){
  using(var bmp=new Bitmap(Width,Height)){
   DrawToBitmap(bmp,ClientRectangle);
   if(output!=null)bmp.Save(output+".png");
  }
 }
 static void Expect(bool ok,string message){
  if(!ok)throw new Exception(message);
 }
 Point Target(string key){
  var h=hits.Find(i=>i.key==key);
  Expect(h!=null&&ClientRectangle.Contains(h.r),"missing or clipped "+key);
  return new Point(h.r.Left+h.r.Width/2,h.r.Top+h.r.Height/2);
 }
 void ClickAt(Point p){
  OnMouseDown(new MouseEventArgs(MouseButtons.Left,1,p.X,p.Y,0));CheckRender();
 }
 void Press(string key){ClickAt(Target(key));}
 void PointAt(Point p){
  OnMouseMove(new MouseEventArgs(MouseButtons.None,0,p.X,p.Y,0));CheckRender();
 }
 void Wheel(Point p,int delta){
  OnMouseWheel(new MouseEventArgs(MouseButtons.None,0,p.X,p.Y,delta));CheckRender();
 }
 void NativeTips(){
  string popup=null;
  tips.Popup+=(sender,args)=>popup=tips.GetToolTip(this);
  TopMost=false;
  Location=new Point(-6000,-6000);
  Show();
  try{
   foreach(var id in new[]{"ketchup-video","why","bro","teach","why"}){
    var point=Target("tool:/pstack:"+id);
    PointAt(point);delay.Stop();popup=null;
    PresentHint(point);
    Application.DoEvents();
    Console.WriteLine("WinForms popup "+(popup??"(none)").Split('\n')[0]);
    Expect(popup!=null && popup.StartsWith("/pstack:"+id+"\n"),"tooltip popup "+id);
   }
   // The timer must not display an old row when the cursor has already crossed into the next one.
   popup=null;
   PresentHint(Target("tool:/pstack:teach"));
   Expect(popup==null,"stale timer displayed previous row");
   Press("tab:更多");
   var pt=Target(hits.First(h=>h.key.StartsWith("tool:")).key);
   PointAt(pt);delay.Stop();PresentHint(pt);
   var first=popup;
   Wheel(pt,-120);delay.Stop();PresentHint(pt);
   var idAfterScroll=hits.Find(h=>h.r.Contains(pt)).key.Substring(5);
   Expect(popup!=null&&popup!=first&&popup.StartsWith(idAfterScroll+"\n"),"native tooltip after wheel");
   Console.WriteLine("WinForms stationary pointer "+first.Split('\n')[0]+" -> "+idAfterScroll);
   ForgetPointer();
  }finally{Hide();}
 }
 void Exercise(string output){
  watch.Stop();
  var draft=new Scratch{hwnd=Handle,bounds=new Rectangle(24,610,957,75)};
  host=draft;ReadPrefix("");LayoutBar();CheckRender();
  Action<string> check=body=>{
   string cmd=body==""?"":Host.Lead+body+Host.Tail;
   Expect(notice=="" && draft.draft==cmd,"expected "+cmd+" got "+draft.draft);
  };
  Press("list");Press("mode:pstack");
  Console.WriteLine("dropdown: full panel="+(open=="all")+", attempted draft write="+(draft.writes!=0));
  Expect(open=="all"&&shown.name=="pstack"&&draft.writes==0,"browse pstack");check("");
  CheckRender(Path.Combine(output,"browse-pstack"));
  Press("tab:Learn");
  foreach(string id in new[]{"why","ketchup-video","teach","ketchup","how","why"}){
   string key="tool:/pstack:"+id;
   PointAt(Target(key));
   Expect(hover==key&&hint.StartsWith("/pstack:"+id+"\n"),"hover "+id);
  }
  CheckRender(Path.Combine(output,"hover-why"));
  Press("tab:更多");
  Point pt=Target(hits.First(h=>h.key.StartsWith("tool:")).key);
  PointAt(pt);string before=hint;
  Wheel(pt,-120);
  var row=hits.Find(h=>h.r.Contains(pt));
  Console.WriteLine("wheel: row="+row.key+" tooltip="+hint.Split('\n')[0]+" match="+(hint==row.tip));
  Expect(before!=hint&&hint==row.tip&&hover==row.key,"wheel must refresh stationary pointer");
  ClickAt(pt);check(row.key.Substring(5));ClickAt(pt);check("");
  Press("tab:Ask");Press("tool:/pstack:recall");check("/pstack:recall");
  Press("upper");check("--mode pstack /pstack:recall");
  Expect(open=="all","on closed the panel");
  Press("list");Press("mode:ponytail");check("--mode pstack /pstack:recall");
  Expect(open=="all"&&shown.name=="ponytail","browse ponytail");
  CheckRender(Path.Combine(output,"browse-ponytail"));
  foreach(var strength in new[]{"lite","ultra","full"}){
   Press("upper"+strength);check("--mode ponytail --level "+strength+" /pstack:recall");
   Expect(open=="all","level closed panel");
  }
  Press("flow:pstack");Press("tab:Learn");Press("tool:/pstack:why");
  check("--mode ponytail --level full /pstack:recall /pstack:why");
  CheckRender(Path.Combine(output,"mixed"));
  Press("tool:/pstack:why");Press("tab:Ask");Press("tool:/pstack:recall");
  check("--mode ponytail --level full");
  Press("all");Expect(open=="","close panel");check("--mode ponytail --level full");
  Press("all");Press("lowerfull");check("");
  Press("list");Press("mode:ponytail");check("");
  Press("upperlite");check("--mode ponytail --level lite");
  Press("list");Press("mode:ponytail");check("--mode ponytail --level lite");
  Press("upperlite");check("");
  CheckRender(Path.Combine(output,"levels"));
  foreach(int w in new[]{570,380,957}){
   host.bounds=new Rectangle(24,610,w,75);LayoutBar();CheckRender(Path.Combine(output,"width-"+w));
   Target("upperlite");Target("upperfull");Target("upperultra");Target("all");
  }
  var f=new Flow{name="demo",kind="Demo",about="No tools",mode=true,level="B",levels=new[]{"A","B"}};
  flows.Add(f);Press("list");Press("mode:demo");check("");
  Target("flow:demo");Press("upperA");check("--mode demo --level A");
  Press("list");Press("off");check("--mode off");
  Expect(open=="","off");
  Browse(flows.Find(a=>a.name=="pstack"));CheckRender();Press("tab:Learn");NativeTips();
  Console.WriteLine("PASS browse, on, standalone tool, levels, retained mode, multi-select, removal, scroll, widths, empty plugin, off");
 }
 public static void TestPanel(string output){
  Host.SetProcessDpiAwarenessContext((IntPtr)(-4));
  Application.EnableVisualStyles();
  Directory.CreateDirectory(output);
  using(var b=new Bar(false))b.Exercise(output);
 }
}
class InteractionTest{
 [STAThread] public static int Main(string[] args){
  try {Bar.TestPanel(args[0]);return 0;}
  catch(Exception ex){Console.Error.WriteLine(ex.ToString());return 1;}
 }
}