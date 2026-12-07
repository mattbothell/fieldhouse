# Lists the apps in the Start menu (desktop programs and Microsoft Store apps) as JSON,
# saving each one's icon as a 256-pixel PNG in -OutDir. Used by main.mjs.
# Each app opens with: explorer.exe shell:AppsFolder\<appId>
param([Parameter(Mandatory = $true)][string]$OutDir)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

# The shell draws any Start-menu item's icon at a large size, for Store apps too.
# (Written for the C# 5 compiler that Windows PowerShell uses.)
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;

public static class LauncherIcon {
  [ComImport, Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IShellItemImageFactory {
    [PreserveSig] int GetImage(SIZE size, int flags, out IntPtr phbm);
  }
  [StructLayout(LayoutKind.Sequential)]
  struct SIZE { public int cx; public int cy; }

  [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)]
  static extern void SHCreateItemFromParsingName(string path, IntPtr pbc, [MarshalAs(UnmanagedType.LPStruct)] Guid riid, [MarshalAs(UnmanagedType.Interface)] out IShellItemImageFactory item);
  [DllImport("gdi32.dll")]
  static extern bool DeleteObject(IntPtr h);

  public static bool Save(string parsingName, string outPath, int size) {
    IShellItemImageFactory factory;
    SHCreateItemFromParsingName(parsingName, IntPtr.Zero, typeof(IShellItemImageFactory).GUID, out factory);
    SIZE s; s.cx = size; s.cy = size;
    IntPtr hbm;
    // SIIGBF_BIGGERSIZEOK | SIIGBF_ICONONLY
    if (factory.GetImage(s, 0x1 | 0x4, out hbm) != 0 || hbm == IntPtr.Zero) return false;
    try {
      using (Bitmap src = Image.FromHbitmap(hbm)) {
        // FromHbitmap drops transparency; read the pixels again with their alpha.
        Rectangle r = new Rectangle(0, 0, src.Width, src.Height);
        BitmapData d = src.LockBits(r, ImageLockMode.ReadOnly, src.PixelFormat);
        try {
          bool hasAlpha = false;
          if (Image.GetPixelFormatSize(src.PixelFormat) == 32) {
            byte[] px = new byte[Math.Abs(d.Stride) * d.Height];
            Marshal.Copy(d.Scan0, px, 0, px.Length);
            for (int i = 3; i < px.Length; i += 4) { if (px[i] != 0) { hasAlpha = true; break; } }
          }
          if (hasAlpha) {
            using (Bitmap wrap = new Bitmap(d.Width, d.Height, d.Stride, PixelFormat.Format32bppArgb, d.Scan0))
            using (Bitmap copy = new Bitmap(wrap)) { copy.Save(outPath, ImageFormat.Png); }
          } else {
            using (Bitmap copy = new Bitmap(src)) { copy.Save(outPath, ImageFormat.Png); }
          }
        } finally { src.UnlockBits(d); }
      }
    } finally { DeleteObject(hbm); }
    return true;
  }
}
'@

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

# Leave out uninstallers, manuals, web links and the like that also live in the Start menu.
$skipName = '(?i)\b(uninstall|readme|read me|help|documentation|release notes|license|manual|website|changelog)\b'
$skipId = '(?i)(\.(url|txt|chm|pdf|html?|rtf|md|log|ini)$|^https?:)'

$sha = [System.Security.Cryptography.SHA1]::Create()
$apps = foreach ($a in (Get-StartApps)) {
  if ($a.Name -match $skipName -or $a.AppID -match $skipId) { continue }
  $hash = ([BitConverter]::ToString($sha.ComputeHash([System.Text.Encoding]::UTF8.GetBytes($a.AppID))) -replace '-', '').Substring(0, 16).ToLower()
  $png = Join-Path $OutDir "$hash.png"
  if (-not (Test-Path $png)) {
    try { [void][LauncherIcon]::Save('shell:AppsFolder\' + $a.AppID, $png, 256) } catch {}
  }
  [pscustomobject]@{
    name  = $a.Name
    appId = $a.AppID
    icon  = $(if (Test-Path $png) { $png } else { $null })
  }
}
ConvertTo-Json -InputObject @($apps) -Compress
