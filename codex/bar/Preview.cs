using System;
using System.IO;
using System.Drawing;
using System.Windows.Forms;
partial class Bar{
 void BeginTest(){}
 public static void PreviewNow(){Preview.Run();}
 class Preview {
  [STAThread] public static void Run(){
   Host.SetProcessDpiAwarenessContext((IntPtr)(-4));
   Application.EnableVisualStyles();
   var b=new Bar(false);b.watch.Stop();
   b.scale=1;b.normal=new Font("Microsoft YaHei UI",16,FontStyle.Regular,GraphicsUnit.Pixel);
   b.bold=new Font(b.normal,FontStyle.Bold);
   b.mode=b.flows.Find(f=>f.name=="ponytail");b.level="full";b.open="all";
   b.SelectFlow(b.flows.Find(f=>f.name=="pstack"));b.tab="Evolve";
   foreach(int w in new[]{922,570,380}){
    b.Size=new Size(w,303);
    using(var bmp=new Bitmap(w,303)){b.DrawToBitmap(bmp,new Rectangle(0,0,w,303));bmp.Save(Path.Combine(store,"preview-"+w+".png"));}
   }
  }
 }
}
class Render{[STAThread]public static void Main(){Bar.PreviewNow();}}