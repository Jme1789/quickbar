using System;
using System.Runtime.InteropServices;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Text;
using System.Linq;
using System.Collections.Generic;
using System.Windows.Automation;
using System.Windows.Forms;
using System.Web.Script.Serialization;
using System.Threading;
using UI=System.Windows.Automation.AutomationElement;
using Timer=System.Windows.Forms.Timer;

class Item {public string label,id,tip; public bool ok;}
class Flow {
 public string name,kind,about,level;
 public bool mode;
 public string[] levels;
 public object[][] groups;
 public List<string> tabs=new List<string>();
 public Dictionary<string,Item[]> tools=new Dictionary<string,Item[]>();
}
class Host {
 [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hwnd);
 [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hwnd,out uint pid);
 [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr context);
 [DllImport("user32.dll")] public static extern uint GetDpiForWindow(IntPtr hwnd);
 [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(Point p);
 [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr hwnd,uint flags);
 [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr hwnd,IntPtr after,int x,int y,int w,int h,uint flags);
 public void Uncover(IntPtr bar,Rectangle r){
  // Two topmost windows can change order when UIA focuses the composer.
  // Only repair a hit on the host itself. Leave popups and other apps alone.
  const uint GA_ROOT=2, SWP_NOSIZE=1, SWP_NOMOVE=2, SWP_NOACTIVATE=16, SWP_NOOWNERZORDER=512;
  var mid=new Point(r.Left+r.Width/2,r.Top+r.Height/2);
  if(GetAncestor(WindowFromPoint(mid),GA_ROOT)!=hwnd||GetForegroundWindow()!=hwnd||IsIconic(hwnd))return;
  SetWindowPos(bar,(IntPtr)(-1),0,0,0,0,SWP_NOSIZE|SWP_NOMOVE|SWP_NOACTIVATE|SWP_NOOWNERZORDER);
 }
 [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
 public bool DismissRequested(){
  return GetForegroundWindow()==hwnd && (GetAsyncKeyState(27)<0 ||
   ((Control.MouseButtons&MouseButtons.Left)!=0 && bounds.Contains(Cursor.Position)));
 }
 [StructLayout(LayoutKind.Explicit,Size=40)]
 struct Input {
  [FieldOffset(0)]public uint type;
  [FieldOffset(8)]public ushort vk;
  [FieldOffset(10)]public ushort code;
  [FieldOffset(12)]public uint flags;
 }
 [DllImport("user32.dll",SetLastError=true)] static extern uint SendInput(uint n,Input[] data,int size);
 public IntPtr hwnd;
 public UI edit,box;
 public TextPattern text;
 public string key;
 public Rectangle bounds;
 public const string Lead="$quickbar:quickbar ", Tail=" ｜ ";
 public static IntPtr Window(){
  var w=GetForegroundWindow();
  if(w==IntPtr.Zero||IsIconic(w))return IntPtr.Zero;
  uint id; GetWindowThreadProcessId(w,out id);
  using(var p=Process.GetProcessById((int)id)){
   if(!String.Equals(p.ProcessName,"ChatGPT",StringComparison.OrdinalIgnoreCase)&&!String.Equals(p.ProcessName,"Codex",StringComparison.OrdinalIgnoreCase))return IntPtr.Zero;
   if(p.MainModule.FileName.IndexOf(@"\OpenAI.Codex_",StringComparison.OrdinalIgnoreCase)<0)return IntPtr.Zero;
  }
  return w;
 }
 public static Host Find(IntPtr hwnd){
  var w=UI.FromHandle(hwnd);
  Host best=null;
  foreach(UI el in w.FindAll(TreeScope.Descendants,new PropertyCondition(UI.ControlTypeProperty,ControlType.Edit))){
   if(!el.Current.ClassName.Contains("ProseMirror")||el.Current.IsOffscreen||!el.Current.IsEnabled)continue;
   var p=TreeWalker.RawViewWalker.GetParent(el);
   if(p==null||!p.Current.ClassName.Contains("ComposerLayoutBody"))continue;
   var h=new Host{hwnd=hwnd,edit=el,box=p,text=(TextPattern)el.GetCurrentPattern(TextPattern.Pattern),key=String.Join(".",el.GetRuntimeId())};
   if(h.Refresh()&&(best==null||el.Current.HasKeyboardFocus||h.bounds.Bottom>best.bounds.Bottom))best=h;
   if(el.Current.HasKeyboardFocus)break;
  }
  return best;
 }
 public bool Refresh(){
  var r=box.Current.BoundingRectangle;
  if(r.IsEmpty||r.Width<260||r.Height<30||edit.Current.IsOffscreen||!edit.Current.IsEnabled)return false;
  bounds=Rectangle.Round(new RectangleF((float)r.Left,(float)r.Top,(float)r.Width,(float)r.Height));
  return true;
 }
 public string Prefix(){
  var r=text.DocumentRange;
  if(r.GetText(Lead.Length)!=Lead)return "";
  var s=r.GetText(1024);int i=s.IndexOf(Tail,StringComparison.Ordinal);
  if(i<0)return null;
  return s.Substring(0,i+Tail.Length);
 }
 public bool Empty(){return String.IsNullOrWhiteSpace(text.DocumentRange.GetText(2))&&text.DocumentRange.GetText(2).Length<=1;}
 // Select only the command span. Never replace the whole draft or paste clipboard contents.
 public virtual bool Replace(string old,string next){
  if(old==null||next.Length>960||next.Any(c=>Char.IsControl(c))||Window()!=hwnd||!Refresh()||Prefix()!=old)return false;
  if(new[]{0x10,0x11,0x12,0x5B,0x5C}.Any(k=>GetAsyncKeyState(k)<0))return false;
  if(!edit.Current.HasKeyboardFocus)edit.SetFocus();
  Thread.Sleep(55);
  if(old!=""||!Empty()){
  if(!edit.Current.HasKeyboardFocus||Window()!=hwnd)return false;
  var nav=new List<Input>();
  Action<ushort,uint> key=(k,f)=>nav.Add(new Input{type=1,vk=k,flags=f});
  key(17,0);key(36,1);key(36,3);key(17,2);
  if(old.Length>0){
   key(16,0);
   for(int i=0;i<old.Length;i++){key(39,1);key(39,3);}
   key(16,2);
  }
  if(SendInput((uint)nav.Count,nav.ToArray(),40)!=nav.Count)return false;
  Thread.Sleep(95);
  var selected=text.GetSelection();
  if(selected.Length!=1||selected[0].GetText(-1)!=old)throw new Exception("selection "+selected.Length+" len "+(selected.Length>0?selected[0].GetText(-1).Length:-1)+" expected "+old.Length);
  }
  if(!edit.Current.HasKeyboardFocus||Window()!=hwnd)throw new Exception("focus");
  var keys=new List<Input>();
  foreach(char c in next){
   keys.Add(new Input{type=1,code=c,flags=4});keys.Add(new Input{type=1,code=c,flags=6});
  }
  if(keys.Count==0&&old.Length>0){
   keys.Add(new Input{type=1,vk=8});keys.Add(new Input{type=1,vk=8,flags=2});
  }
  if(keys.Count>0&&SendInput((uint)keys.Count,keys.ToArray(),40)!=keys.Count)return false;
  for(int i=0;i<12;i++){Thread.Sleep(25);if(Prefix()==next)return true;}
  return false;
 }
}
partial class Bar:Form {
 class Hit {public Rectangle r;public Action a;public string tip,key;}
 List<Hit> hits=new List<Hit>();
 List<Flow> flows;
 List<string> picked=new List<string>();
 // 浏览只改 shown。mode、level 和 picked 对应当前草稿。
 Flow shown,mode;
 string level="",tab="",open="",prefix="",notice="",hover="";
 bool off=false,mini=false,testing;
 int scroll=0,side=0,tabScroll=0,menuScroll=0;
 bool reveal;
 Point? pointer;
 string hint="";
 Timer delay=new Timer{Interval=420},dismiss=new Timer{Interval=30};
 DateTime until;
 Host host;
 Timer watch=new Timer{Interval=220};
 ToolTip tips=new ToolTip{ShowAlways=true};
 Font normal,bold;
 float scale;
 const int band=49;
 static Color white=Color.FromArgb(246,246,246),muted=Color.FromArgb(174,174,174),line=Color.FromArgb(76,76,76),hot=Color.FromArgb(68,68,68);
 static string dir=AppDomain.CurrentDomain.BaseDirectory;
 static string store=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),".codex","quickbar");
 static string Fetch(){
  var psi=new ProcessStartInfo("node.exe","\""+Path.GetFullPath(Path.Combine(dir,@"..\plugins\quickbar\quickbar.mjs"))+"\" bar"){
   UseShellExecute=false,CreateNoWindow=true,RedirectStandardOutput=true,StandardOutputEncoding=Encoding.UTF8};
  using(var p=Process.Start(psi)){
   var json=p.StandardOutput.ReadToEnd();p.WaitForExit();if(p.ExitCode!=0)throw new Exception("无法加载本机清单");return json;
  }
 }
 void LoadData(){
  var js=new JavaScriptSerializer();
  flows=js.Deserialize<List<Flow>>(Fetch());
  foreach(var f in flows)foreach(var pair in f.groups){
   string k=(string)pair[0];f.tabs.Add(k);f.tools[k]=js.ConvertToType<Item[]>(pair[1]);
  }
  shown=flows.First(f=>f.mode||f.tabs.Count>0);tab=shown.tabs.FirstOrDefault();
 }
 public Bar(bool test){
  testing=test;LoadData();
  Text="QuickBar · Codex";Name="QuickBar";ShowInTaskbar=false;TopMost=true;
  FormBorderStyle=FormBorderStyle.None;StartPosition=FormStartPosition.Manual;AutoScaleMode=AutoScaleMode.None;
  DoubleBuffered=true;BackColor=Color.FromArgb(37,37,37);
  watch.Tick+=(s,e)=>Track();watch.Start();
  delay.Tick+=(s,e)=>ShowHint();
  dismiss.Tick+=(s,e)=>{if(host!=null&&host.DismissRequested())ClosePanel();};
  MouseLeave+=(s,e)=>ForgetPointer();
  VisibleChanged+=(s,e)=>{dismiss.Enabled=Visible&&open!="";if(!Visible)ForgetPointer();};
 }
 protected override bool ShowWithoutActivation{get{return true;}}
 protected override CreateParams CreateParams{get{var cp=base.CreateParams;cp.ExStyle|=0x08000000|0x80;return cp;}}
 protected override void WndProc(ref Message m){
  if(m.Msg==0x21){m.Result=(IntPtr)3;return;}
  base.WndProc(ref m);
 }
 int P(int n){return (int)Math.Round(n*scale);}
 int W{get{return (int)Math.Round(Width/scale);}}
 int H{get{return (int)Math.Round(Height/scale);}}
 void LayoutBar(){
  if(host==null)return;
  var b=host.bounds;
  var sc=Screen.FromRectangle(b).WorkingArea;
  float s=Math.Min(Host.GetDpiForWindow(host.hwnd)/96f,Math.Max(.82f,b.Width/760f));
  if(s!=scale){
   scale=s;if(normal!=null){normal.Dispose();bold.Dispose();}
   normal=new Font("Microsoft YaHei UI",16*scale,FontStyle.Regular,GraphicsUnit.Pixel);
   bold=new Font(normal,FontStyle.Bold);
  }
  int room=(int)((b.Top-sc.Top)/scale)-10;
  int rows=Math.Max(0,Math.Min(8,(room-band-46)/26));
  int h=mini?29:band;
  if(!mini&&open!=""&&rows>=2){
   if(open=="all")h+=46+rows*26;
   else h+=12+Math.Min(rows,open=="list"?flows.Count(f=>f.mode)+1:shown.tools[tab].Length)*26;
  }
  int width=mini?P(105):b.Width;
  Rectangle next=new Rectangle(b.Left,b.Top-P(h+7),width,P(h));
  if(next.Top<sc.Top){Hide();return;}
  if(Bounds!=next){
   ForgetPointer();
   Bounds=next;
   using(var path=Round(ClientRectangle,P(12))){
    var prev=Region;Region=new Region(path);if(prev!=null)prev.Dispose();
   }
   Invalidate();
  }
  if(!Visible&&Host.GetForegroundWindow()==host.hwnd)Show();
  dismiss.Enabled=Visible&&open!="";
  if(Visible)host.Uncover(Handle,Bounds);
 }
 void Track(){
  try{
   var w=Host.GetForegroundWindow();
   if(host==null||host.hwnd!=w||Host.IsIconic(w)||!host.Refresh()){
    if(Visible)Hide();
    if(Host.Window()==IntPtr.Zero)return;
    var h=Host.Find(w);if(h==null){host=null;return;}
    if(host==null||host.key!=h.key){open="";ForgetPointer();prefix=null;mini=false;}
    host=h;
   }
   var now=host.Prefix();
   if(now!=prefix){ReadPrefix(now);Invalidate();}
   if(notice!=""&&DateTime.Now>until){notice="";Invalidate();}
   LayoutBar();
  }catch(Exception e){if(testing)File.AppendAllText(Path.Combine(store,"bar-test.txt"),e.GetType().Name+"\n");host=null;if(Visible)Hide();}
 }
 void ReadPrefix(string raw){
  prefix=raw;mode=null;level="";picked.Clear();off=false;
  if(String.IsNullOrEmpty(raw))return;
  var a=raw.Substring(Host.Lead.Length,raw.Length-Host.Lead.Length-Host.Tail.Length).Split(' ');
  for(int i=0;i<a.Length;i++){
   if(a[i]=="--mode"&&i+1<a.Length){var name=a[++i];mode=flows.Find(f=>f.name==name&&f.mode);off=name=="off";}
   else if(a[i]=="--level"&&i+1<a.Length)level=a[++i];
   else picked.Add(a[i]);
  }
 }
 void Apply(){
  string body=(mode==null?(off?"--mode off":""):"--mode "+mode.name+(level==""?"":" --level "+level));
  body=(body+" "+String.Join(" ",picked)).Trim();
  var cmd=body==""?"":Host.Lead+body+Host.Tail;
  try{
   if(host.Replace(prefix,cmd)){prefix=cmd;notice="";Invalidate();return;}
   ReadPrefix(host.Prefix());
  }catch(Exception ex){
   if(testing)File.AppendAllText(Path.Combine(store,"bar-test.txt"),"replace "+ex.Message+"\n");
   ReadPrefix(prefix);
  }finally{
   if(Visible&&host!=null)host.Uncover(Handle,Bounds);
  }
  notice="未写入，请先点输入框，检查指令前缀";until=DateTime.Now.AddSeconds(4);Invalidate();
 }
 void SelectFlow(Flow f){
  shown=f;tab=f.tabs.FirstOrDefault();scroll=tabScroll=0;reveal=true;Invalidate();
 }
 void Browse(Flow f){
  SelectFlow(f);open="all";mini=false;LayoutBar();
 }
 void ClosePanel(){open="";LayoutBar();Invalidate();}
 string ActiveLevel{get{return mode!=null&&level==""?mode.level:level;}}
 void Choose(Flow f,string l){
  if(f!=null&&mode==f&&ActiveLevel==l){mode=null;level="";off=false;}
  else{mode=f;level=l;off=f==null&&!off;}
  Apply();
 }
 void Toggle(Item t){if(!picked.Remove(t.id))picked.Add(t.id);Apply();}
 void Expand(string key){
  open=open==key?"":key;mini=false;
  if(open=="list")menuScroll=0;
  if(open=="all")reveal=true;
  if(open.StartsWith("group:"))scroll=0;
  LayoutBar();Invalidate();
 }
 static GraphicsPath Round(Rectangle r,int radius){
  int d=Math.Min(radius*2,Math.Min(r.Width,r.Height));var p=new GraphicsPath();
  p.AddArc(r.Left,r.Top,d,d,180,90);p.AddArc(r.Right-d,r.Top,d,d,270,90);
  p.AddArc(r.Right-d,r.Bottom-d,d,d,0,90);p.AddArc(r.Left,r.Bottom-d,d,d,90,90);p.CloseFigure();return p;
 }
 Graphics canvas;
 Rectangle Rect(int x,int y,int w,int h){return new Rectangle(P(x),P(y),P(w),P(h));}
 int Measure(string t){return (int)Math.Ceiling(TextRenderer.MeasureText(t,normal,new Size(2000,100),TextFormatFlags.NoPadding|TextFormatFlags.SingleLine).Width/scale);}
 void Draw(string t,int x,int y,int w,int h,Color c,bool center=false,bool heavy=false){
  if(w<1)return;
  TextRenderer.DrawText(canvas,t,heavy?bold:normal,Rect(x,y,w,h),c,TextFormatFlags.EndEllipsis|TextFormatFlags.SingleLine|TextFormatFlags.NoPadding|TextFormatFlags.NoPrefix|TextFormatFlags.VerticalCenter|(center?TextFormatFlags.HorizontalCenter:TextFormatFlags.Left));
 }
 void Line(int x,int y,int w,int h=1){using(var brush=new SolidBrush(line))canvas.FillRectangle(brush,Rect(x,y,w,h));}
 void Fill(Rectangle r,Color c){using(var p=Round(r,P(8)))using(var b=new SolidBrush(c))canvas.FillPath(b,p);}
 int Button(string key,string t,int x,int y,Action act,int state=0,string tip="",int max=999,int height=32){
  int w=Math.Min(max,Measure(t)+22);
  if(w<=8)return 0;
  var r=Rect(x,y,w,height);hits.Add(new Hit{r=r,a=act,tip=tip,key=key});
  if(state==2||state==1||hover==key)Fill(r,state==2?white:hot);
  Draw(t,x+4,y,w-8,height,state==2?BackColor:state==-1?muted:white,true);return w+3;
 }
 int Levels(Flow f,int x,int y,string id){
  if(f==null||!f.mode)return x;
  var options=f.levels.Length==0?new[]{""}:f.levels;
  int room=W-x-(id=="upper"?100:112);
  if(id=="lower"&&options.Sum(l=>Measure(l==""?"on":l)+25)>room)return x;
  int max=Math.Max(34,room/options.Length-3);
  foreach(string l in options){
   x+=Button(id+l,l==""?"on":l,x,y,()=>Choose(f,l),mode==f&&l==ActiveLevel?2:-1,(l==""?"on":l)+" · 启用此工作流，再点一次取消",max);
  }
  return x;
 }
 int Split{get{return Math.Max(126,Math.Min(226,W/4));}}
 void Tabs(int x,int y){
  var f=shown;
  if(f.mode){x=Levels(f,x,y,"upper");Line(x+3,y+8,1,16);x+=15;}
  if(tabScroll>0)x+=Button("prev","‹",x,y,()=>{tabScroll--;});
  for(int i=tabScroll;i<f.tabs.Count;i++){
   var k=f.tabs[i];
   if(x+Measure(k)+26>W-42&&i>tabScroll){Button("next","›",W-43,y,()=>{tabScroll++;});break;}
   x+=Button("tab:"+k,k,x,y,()=>{tab=k;scroll=0;},k==tab?1:0,k,W-x-40);
  }
 }
 void Side(int y,int height){
  var lines=new List<KeyValuePair<string,Flow>>();string last="";
  foreach(var f in flows.Where(f=>f.mode||f.tabs.Count!=0)){
   if(last!=f.kind){last=f.kind;lines.Add(new KeyValuePair<string,Flow>(last,null));}
   lines.Add(new KeyValuePair<string,Flow>(f.name,f));
  }
  int n=Math.Max(1,height/28);
  if(reveal){
   int i=lines.FindIndex(l=>l.Value==shown);
   if(i<side||i>=side+n)side=Math.Max(0,i-(n>1?1:0));
   reveal=false;
  }
  side=Math.Min(side,Math.Max(0,lines.Count-n));
  foreach(var l in lines.Skip(side).Take(n)){
   var f=l.Value;
   if(f==null)Draw(l.Key,16,y,Split-28,28,muted);
   else Button("flow:"+f.name,f.name,9,y,()=>SelectFlow(f),shown==f?1:0,f.name+"   "+f.about,Split-22,28);
   y+=28;
  }
  if(lines.Count>n){int h=Math.Max(14,height*n/lines.Count);Line(Split-4,9+(height-h)*side/(lines.Count-n),2,h);}
 }
 void Rows(int x,int y,int end){
  if(tab==null){Draw("此工作流没有附加工具",x+8,y,W-x-16,26,muted);return;}
  var all=shown.tools[tab];int n=Math.Max(1,(end-y)/26);
  scroll=Math.Min(scroll,Math.Max(0,all.Length-n));
  int room=W-18-x,nick=room>490?62:55;
  int cmd=Math.Min(292,(int)((room-nick)*.52));
  foreach(var t in all.Skip(scroll).Take(n)){
   bool on=picked.Contains(t.id);
   string key="tool:"+t.id;
   var r=Rect(x,y,room,26);
   hits.Add(new Hit{key=key,r=r,a=t.ok?(Action)(()=>Toggle(t)):null,tip=t.id+"\n"+t.tip+(t.ok?"":"\nCodex 未安装这个命令")});
   if(hover==key||on)Fill(r,hot);
   Color c=t.ok?white:Color.FromArgb(134,134,134);
   Draw(on?"✓":t.ok?"+":"–",x+4,y,20,26,on?white:muted,true);
   bool named=t.label!=t.id.TrimStart('/');
   if(named)Draw(t.label,x+25,y,nick-4,26,c,false,true);
   int dx=x+25+(named?nick:0),cw=room<380?x+room-dx:cmd+(named?0:nick);
   Draw(t.id,dx,y,cw-5,26,c);
   if(room>=380)Draw(t.tip,dx+cw,y,x+room-dx-cw,26,muted);
   y+=26;
  }
  if(all.Length>n){int h=Math.Max(14,n*n*26/all.Length);Line(W-10,end-26*n+(n*26-h)*scroll/(all.Length-n),2,h);}
 }
 protected override void OnPaint(PaintEventArgs e){
  base.OnPaint(e);canvas=e.Graphics;canvas.SmoothingMode=SmoothingMode.AntiAlias;hits.Clear();
  if(mini){Button("show","QuickBar ▴",0,0,()=>{mini=false;LayoutBar();},0,"展开",W,29);SyncHover();return;}
  int bottom=H-band,y=bottom+8;
  if(bottom>0){
   if(open=="all"){Side(8,bottom-14);Tabs(Split+6,8);Line(Split+4,44,W-Split-16);Rows(Split+6,48,bottom+2);}
   else if(open=="list"){
    var options=flows.Where(f=>f.mode).ToList();
    int ty=6,count=Math.Max(1,(bottom-12)/26-1);
    menuScroll=Math.Min(menuScroll,Math.Max(0,options.Count-count));
    foreach(var f in options.Skip(menuScroll).Take(count)){
     Button("mode:"+f.name,f.name,10,ty,()=>Browse(f),mode==f?2:0,f.about,148,26);
     hits[hits.Count-1].r=Rect(10,ty,W-20,26);
     Draw(f.about,166,ty,W-180,26,muted);ty+=26;
    }
    Button("off","off",10,ty,()=>{Choose(null,"");ClosePanel();},off?2:0,"明确停用当前对话的工作流",140,26);
    hits[hits.Count-1].r=Rect(10,ty,W-20,26);
    Draw("关闭当前对话的工作流",166,ty,W-180,26,muted);
   }else Rows(10,5,bottom-3);
   Line(10,bottom,W-20);
  }
  int x=10+Button("list",(mode==null?"off":mode.name)+(open=="list"?" ▴":" ▾"),10,y,()=>Expand("list"),open=="list"?1:off?2:0,"浏览工作流 · 选中后展开工具面板",Math.Min(W-126,208));
  if(W>460)x=Levels(mode,x+4,y,"lower");
  int end=W-9;
  Action<string,string,Action,string> right=(key,t,act,tip)=>{
   int w=Measure(t)+22;if(end-w<x+3)return;end-=w;
   Button(key,t,end,y,act,open==key?1:0,tip);end-=3;
  };
  right("mini","–",()=>{mini=true;open="";LayoutBar();},"缩成小条 · 右键打开菜单");
  right("all","All",()=>Expand("all"),"全部工具 · 左右两栏均可滚动");
  if(mode!=null&&notice==""){
   Line(end-3,y+8,1,16);end-=10;
   foreach(var k in mode.tabs.Where(k=>k!="更多").Reverse()){
    right("group:"+k,k,()=>{
     shown=mode;tab=k;scroll=0;
     if(open=="all"){reveal=true;tabScroll=0;}
     else Expand("group:"+k);
    },k);
   }
  }
  if(notice!="")Draw(notice,x+6,y,end-x-10,32,Color.Bisque);
  else if(picked.Count>0){
   foreach(var id in picked.ToList()){
    var t=flows.SelectMany(f=>f.tools.Values.SelectMany(v=>v)).FirstOrDefault(a=>a.id==id);
    if(t!=null&&x+36<end)x+=Button("picked:"+id,t.label+" ×",x,y,()=>Toggle(t),1,id,end-x);
   }
  }else if(mode==null&&W>440){
   string guide="QuickBar";
   if(open=="all")guide=!shown.mode?"可选工具":shown.levels.Length==0?"点 on 启用，或直接选工具":"选择强度启用，或直接选工具";
   Draw(guide,x+9,y,end-x-16,32,muted);
  }
  SyncHover();
 }
 Hit HitAt(Point pt){return hits.FindLast(h=>h.r.Contains(pt));}
 void ForgetPointer(){
  pointer=null;SyncHover();
 }
 void SyncHover(){
  var hit=pointer.HasValue?HitAt(pointer.Value):null;
  var key=hit==null?"":hit.key;
  var tip=hit==null?"":hit.tip;
  if(key==hover&&hint==tip)return;
  delay.Stop();tips.Hide(this);
  hover=key;hint=tip;
  Cursor=hit!=null&&hit.a!=null?Cursors.Hand:Cursors.Default;
  if(!String.IsNullOrEmpty(hint))delay.Start();
  Invalidate();
 }
 void ShowHint(){
  delay.Stop();
  if(!Visible||!pointer.HasValue||host==null||Host.GetForegroundWindow()!=host.hwnd)return;
  PresentHint(PointToClient(Cursor.Position));
 }
 void PresentHint(Point pt){
  var hit=HitAt(pt);
  if(hit==null||hit.key!=hover||hit.tip!=hint){pointer=pt;SyncHover();return;}
  tips.Show(hit.tip,this,pt.X+P(10),pt.Y+P(20),6500);
 }
 protected override void OnMouseMove(MouseEventArgs e){
  base.OnMouseMove(e);pointer=e.Location;SyncHover();
 }
 protected override void OnMouseWheel(MouseEventArgs e){
  pointer=e.Location;
  int delta=-Math.Sign(e.Delta)*2;
  if(open=="list")menuScroll=Math.Max(0,menuScroll+delta);
  else if(open=="all"&&e.X<P(Split))side=Math.Max(0,side+delta);
  else scroll=Math.Max(0,scroll+delta);
  Refresh();
 }
 protected override void OnMouseDown(MouseEventArgs e){
  base.OnMouseDown(e);ForgetPointer();
  if(e.Button==MouseButtons.Right){
   var menu=new ContextMenuStrip();
   menu.Items.Add("收起 / 展开",null,(s,a)=>{mini=!mini;open="";LayoutBar();});
   menu.Items.Add("刷新工具清单",null,(s,a)=>{LoadData();open="";prefix=null;Track();});
   menu.Items.Add("退出 QuickBar",null,(s,a)=>Application.Exit());
   menu.Closed+=(s,a)=>menu.Dispose();menu.Show(this,e.Location);return;
  }
  if(e.Button!=MouseButtons.Left||host==null)return;
  var b=HitAt(e.Location);
  if(b!=null&&b.a!=null){b.a();Refresh();}
 }
 protected override void Dispose(bool disposing){
  if(disposing){watch.Dispose();dismiss.Dispose();delay.Dispose();tips.Dispose();if(normal!=null)normal.Dispose();if(bold!=null)bold.Dispose();}
  base.Dispose(disposing);
 }
 public void Start(){Track();if(testing)BeginTest();}
 [STAThread] static void Main(string[] args){
  Host.SetProcessDpiAwarenessContext((IntPtr)(-4));
  Application.EnableVisualStyles();
  bool created;
  using(var single=new Mutex(true,@"Local\QuickBar-Codex-Bar",out created)){
   if(!created)return;
   try{
    Directory.CreateDirectory(store);
    var form=new Bar(args.Contains("--test"));
    var timer=new Timer{Interval=100};
    timer.Tick+=(s,e)=>{timer.Stop();form.Start();};timer.Start();
    Application.Run();
   }catch(Exception e){File.WriteAllText(Path.Combine(store,"bar-error.txt"),e.GetType().Name+" "+e.Message);}
  }
 }
}
