param([switch]$Test,[string]$OutputDirectory)
$ErrorActionPreference = "Stop"
$fx = "$env:windir/Microsoft.NET/Framework64/v4.0.30319"
$refs = @('/nologo','/codepage:65001','/platform:x64','/nowarn:0649',
  '/r:System.Drawing.dll','/r:System.Windows.Forms.dll','/r:System.Web.Extensions.dll',
  "/r:$fx/WPF/WindowsBase.dll","/r:$fx/WPF/UIAutomationClient.dll","/r:$fx/WPF/UIAutomationTypes.dll")
Push-Location -LiteralPath $PSScriptRoot
try {
  if ($Test) {
    & "$fx/csc.exe" @refs /target:exe /main:InteractionTest /out:InteractionTest.exe QuickBar.cs Probe.cs InteractionTest.cs
    if ($LASTEXITCODE) { throw 'QuickBar test compile failed' }
    if (!$OutputDirectory) { $OutputDirectory = Join-Path $PSScriptRoot '../../out/codex' }
    & .\InteractionTest.exe $OutputDirectory
    if ($LASTEXITCODE) { throw 'QuickBar interaction test failed' }
  } else {
    & "$fx/csc.exe" @refs /target:winexe /out:QuickBar.exe QuickBar.cs Probe.cs
    if ($LASTEXITCODE) { throw 'QuickBar compile failed' }
  }
} finally {
  Pop-Location
}
