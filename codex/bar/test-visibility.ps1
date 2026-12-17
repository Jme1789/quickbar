# Run with Codex in front. Moves only the QuickBar window, never types or sends input.
$ErrorActionPreference="Stop"
$bar=Get-Process -Name QuickBar | Where-Object {$_.Path -eq (Join-Path $PSScriptRoot "QuickBar.exe")}
if(@($bar).Count -ne 1){throw "Expected one running QuickBar from this directory"}
Add-Type @"
using System;
using System.Runtime.InteropServices;
using System.Threading;
public static class QuickBarVisibility {
 [StructLayout(LayoutKind.Sequential)] struct Rect {public int left,top,right,bottom;}
 [StructLayout(LayoutKind.Sequential)] struct Point {public int x,y;}
 [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd,out int pid);
 [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr w);
 [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr w,out Rect rect);
 [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(Point p);
 [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr w,uint flags);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern IntPtr FindWindow(string c,string title);
 [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr ctx);
 [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr w,IntPtr after,int x,int y,int cx,int cy,uint flags);
 static IntPtr Hit(IntPtr bar){
  Rect r;GetWindowRect(bar,out r);
  return GetAncestor(WindowFromPoint(new Point{x=(r.left+r.right)/2,y=(r.top+r.bottom)/2}),2);
 }
 public static int ForegroundPid(){
  int id;GetWindowThreadProcessId(GetForegroundWindow(),out id);return id;
 }
 public static string Test(int appPid,int barPid){
  var oldDpi=SetThreadDpiAwarenessContext((IntPtr)(-4));
  var w=FindWindow(null,"QuickBar \u00B7 Codex");var fg=GetForegroundWindow();
  const uint flags=0x213;
  bool moved=false;
  try{
   int id;GetWindowThreadProcessId(w,out id);
   if(id!=barPid||ForegroundPid()!=appPid||!IsWindowVisible(w)||Hit(w)!=w)throw new Exception("Bar or host is not visible");
   if(!SetWindowPos(w,fg,0,0,0,0,flags))throw new Exception("Cannot move QuickBar");
   moved=true;
   if(Hit(w)!=fg)throw new Exception("Could not reproduce obstruction");
   for(int i=0;i<40;i++){
    Thread.Sleep(25);
    if(GetForegroundWindow()!=fg)throw new Exception("Foreground changed");
    if(Hit(w)==w&&IsWindowVisible(w)){
     Thread.Sleep(300);
     if(Hit(w)!=w||GetForegroundWindow()!=fg)throw new Exception("Unstable result");
     return "PASS: Codex covered QuickBar, then QuickBar regained hit testing. Focus stayed on Codex.";
    }
   }
   throw new Exception("Bar stayed covered");
  }finally{
   if(moved&&GetForegroundWindow()==fg&&IsWindowVisible(w)&&Hit(w)==fg)SetWindowPos(w,(IntPtr)(-1),0,0,0,0,flags);
   SetThreadDpiAwarenessContext(oldDpi);
  }
 }
}
"@
$app=Get-Process -Id ([QuickBarVisibility]::ForegroundPid())
if($app.Path -notlike '*\OpenAI.Codex_*\app\*' -or $app.ProcessName -notin 'ChatGPT','Codex'){throw 'Bring Codex chat to front first'}
1..3 | ForEach-Object { [QuickBarVisibility]::Test($app.Id,$bar.Id) }
