# Run in a separate Windows PowerShell process from a short, writable scratch directory.
# Uses only the packaged window and owned dialogs. No mouse, keys or debugging port.
param([Parameter(Mandatory=$true)][string]$Fixtures,
      [string]$Exe = "$PSScriptRoot\.work\iwantmysnaps.exe",
      [switch]$CheckUsage)
$ErrorActionPreference = 'Stop'
$Fixtures = (Resolve-Path -LiteralPath $Fixtures).Path
$first = Join-Path $Fixtures 'first.zip'
$second = Join-Path $Fixtures 'second.zip'
if ((Get-FileHash $first).Hash -ne '5B698EDF77AA1F03F5A8AC8FAAB0E6BAE09A817A4FE23FC323AB4669A6E50CE7' -or
    (Get-FileHash $second).Hash -ne 'A1FE58FF9E8707777228C8C3109AAC7C0844C1189684BCEB67F8C2C6671E2939') {
    throw 'Expected the two synthetic caption and rotation fixtures.'
}
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes,System.IO.Compression.FileSystem
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;
public class OwnedDialog {
    delegate bool Callback(IntPtr hwnd,IntPtr p);
    [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr hwnd, Callback callback, IntPtr state);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr hwnd, StringBuilder target,int max);
    [DllImport("user32.dll")] static extern int GetDlgCtrlID(IntPtr hwnd);
    [DllImport("user32.dll")] static extern IntPtr GetLastActivePopup(IntPtr hwnd);
    [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr hwnd, uint command);
    [DllImport("user32.dll")] public static extern IntPtr GetDlgItem(IntPtr hwnd, int id);
    [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr hwnd, uint msg, IntPtr arg, IntPtr data);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern IntPtr SendMessage(IntPtr hwnd, uint msg, IntPtr arg, string data);
    public static IntPtr Popup(IntPtr owner) {
        var h = GetLastActivePopup(owner);
        return h != owner && GetWindow(h,4) == owner ? h : IntPtr.Zero;
    }
    public static void Choose(IntPtr h, int field, string path) {
        IntPtr edit = IntPtr.Zero;
        EnumChildWindows(h,delegate(IntPtr w,IntPtr unused) {
            var b = new StringBuilder(100);
            GetClassName(w,b,100);
            if(b.ToString()=="Edit" && GetDlgCtrlID(w)==field) edit=w;
            return true;
        },IntPtr.Zero);
        if(edit==IntPtr.Zero || SendMessage(edit,12,IntPtr.Zero,path)==IntPtr.Zero)
            throw new Exception("Could not set the dialog path.");
    }
}
'@
function Send-WindowCommand($h, $id) {
    if (!$h -or ![OwnedDialog]::PostMessage($h,273,[IntPtr]$id,[IntPtr]::Zero)) { throw 'Dialog command failed' }
    Start-Sleep -Milliseconds 450
}
function Close-AppWindow($h) {
    if (!$h -or ![OwnedDialog]::PostMessage($h,16,[IntPtr]::Zero,[IntPtr]::Zero)) { throw 'Close failed' }
    Start-Sleep -Milliseconds 400
}
function Wait-Popup {
    for($i=0;$i -lt 60;$i++) {
        $h=[OwnedDialog]::Popup($main)
        if ($h -ne [IntPtr]::Zero) { Start-Sleep -Milliseconds 450; return $h }
        Start-Sleep -Milliseconds 150
    }
    throw 'Missing native dialog'
}
function Find-AppControl($label) {
    $condition=New-Object Windows.Automation.PropertyCondition([Windows.Automation.AutomationElement]::NameProperty,$label)
    for($i=0;$i -lt 100;$i++) {
        $ui=[Windows.Automation.AutomationElement]::FromHandle($main)
        $element=$ui.FindFirst([Windows.Automation.TreeScope]::Descendants,$condition)
        if($element){ return $element }
        Start-Sleep -Milliseconds 200
    }
    throw "Missing control $label"
}
function Invoke-AppControl($label) {
    (Find-AppControl $label).GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke()
}
function Import-Parts {
    $null=Find-AppControl 'select files'
    Start-Sleep -Milliseconds 550
    Invoke-AppControl 'select files'
    $dialog=Wait-Popup
    [OwnedDialog]::Choose($dialog,1148,('"' + $first + '" "' + $second + '"'))
    Send-WindowCommand $dialog 1
    $null=Find-AppControl 'choose folder & restore'
}

$dir=(New-Item -Type Directory -Path (Join-Path $PWD ('test-'+[Guid]::NewGuid().ToString('N').Substring(0,8)))).FullName
$env:TEMP=$env:TMP=$env:TMPDIR=$dir
$env:LOCALAPPDATA=(New-Item -Type Directory -Path (Join-Path $dir 'user')).FullName
$settings=Join-Path $env:LOCALAPPDATA 'iwantmysnaps\usage.sqlite'
$target=Join-Path $dir 'iwantmysnaps.exe'
Copy-Item -LiteralPath $Exe -Destination $target
$env:PATH="$env:SystemRoot\System32;$env:SystemRoot"
$env:LC_ALL=$env:LC_CTYPE=$env:LANG='C'
$clock=[Diagnostics.Stopwatch]::StartNew()
$launcher=Start-Process -FilePath $target -WorkingDirectory $dir -PassThru -WindowStyle Hidden
try {
    for ($i=0;$i -lt 120;$i++) {
        Start-Sleep -Milliseconds 300
        $worker=Get-Process iwantmysnaps -ErrorAction SilentlyContinue |
            Where-Object { $_.Path -like "$dir\iws-*\iwantmysnaps.exe" } | Select-Object -First 1
        if($worker -and $worker.MainWindowHandle -ne [IntPtr]::Zero){break}
    }
    if(!$worker){throw 'Worker not found'}
    $main=$worker.MainWindowHandle
    $null=Find-AppControl 'select files'
    "Packaged import available after $($clock.Elapsed.TotalSeconds) seconds"
    $tools=Split-Path $worker.Path
    $node=Get-Process node | Where-Object { $_.Path -eq "$tools\node.exe" }
    $listeners=@(netstat.exe -ano -p tcp | Select-String "LISTENING\s+$($node.Id)$")
    if ($listeners.Count -ne 1 -or $listeners[0].Line -notmatch '127\.0\.0\.1:(\d+)') {throw 'Unexpected listener'}
    $base="http://127.0.0.1:$($Matches[1])"
    $status=curl.exe --noproxy '*' -s -o NUL -w '%{response_code}' -X POST "$base/api/upload"
    if ($status -ne '403') {throw 'Anonymous access'}
    "$base anonymous HTTP $status"
    if ($CheckUsage) {
        $status=curl.exe --noproxy '*' -s -o NUL -w '%{response_code}' -X POST "$base/api/stats"
        if ($status -ne '403') {throw 'Anonymous stats access'}
        for ($i=0;$i -lt 40 -and !(Test-Path -LiteralPath $settings);$i++) { Start-Sleep -Milliseconds 150 }
        if (!(Test-Path -LiteralPath $settings)) {throw 'Missing isolated first-open record'}
        $notice=New-Object Windows.Automation.PropertyCondition([Windows.Automation.AutomationElement]::NameProperty,'share usage stats')
        if ([Windows.Automation.AutomationElement]::FromHandle($main).FindFirst([Windows.Automation.TreeScope]::Descendants,$notice)) {
            throw 'Unexpected usage switch'
        }
    }

    Import-Parts
    $out=(New-Item -Type Directory -Path (Join-Path $dir ("Photos "+[char]233+" test"))).FullName
    Invoke-AppControl 'choose folder & restore'
    Close-AppWindow (Wait-Popup)
    Invoke-AppControl 'choose folder & restore'
    $dialog=Wait-Popup
    [OwnedDialog]::Choose($dialog,1152,$out)
    Send-WindowCommand $dialog 1
    if ([OwnedDialog]::Popup($main) -eq $dialog) {Send-WindowCommand $dialog 1}
    $null=Find-AppControl 'all done!'
    $null=Find-AppControl 'show in Explorer'
    $cleanup=New-Object Windows.Automation.PropertyCondition([Windows.Automation.AutomationElement]::NameProperty,'clean up temp files')
    if ([Windows.Automation.AutomationElement]::FromHandle($main).FindFirst([Windows.Automation.TreeScope]::Descendants,$cleanup)) {
        throw 'Unexpected manual cleanup control'
    }
    $dest=Get-Item "$tools\exportsnaps\*\destination"
    if ([Text.Encoding]::UTF8.GetString([IO.File]::ReadAllBytes($dest.FullName)) -cne $out) {throw 'Bad folder path or BOM'}
    Invoke-AppControl 'save ZIP'
    $save=Wait-Popup
    $ui=[Windows.Automation.AutomationElement]::FromHandle($save)
    $condition=New-Object Windows.Automation.PropertyCondition([Windows.Automation.AutomationElement]::NameProperty,("Address: "+$out))
    if (!$ui.FindFirst([Windows.Automation.TreeScope]::Descendants,$condition)) {throw 'Unexpected save directory'}
    Send-WindowCommand $save 1
    $null=Find-AppControl 'save another ZIP'
    $reopened=Join-Path $dir 'reopened'
    [IO.Compression.ZipFile]::ExtractToDirectory("$out\snapchat_memories.zip",$reopened)
    $files=Get-ChildItem $reopened -File
    if ($files.Count -ne 2) {throw 'Wrong ZIP contents'}
    foreach ($file in $files) {
        $hash=(Get-FileHash $file.FullName).Hash
        if ($hash -ne (Get-FileHash (Join-Path $out $file.Name)).Hash) {throw 'ZIP and direct copy differ'}
        "$($file.Name) $hash"
    }
    & "$tools\node.exe" "$PSScriptRoot\check.mjs" $reopened
    if($LASTEXITCODE){throw 'Media checks failed'}

    Invoke-AppControl 'start over'
    $null=Find-AppControl 'select files'
    if (Test-Path -LiteralPath $dest.DirectoryName) {throw 'Start over left this session on disk'}
    if (!(Test-Path -LiteralPath "$out\snapchat_memories.zip")) {throw 'Start over deleted a saved ZIP'}
    if ($CheckUsage) {
        & "$tools\node.exe" -e "const db=new (require('node:sqlite').DatabaseSync)(process.argv[1],{readOnly:true});const keys=db.prepare('SELECT key FROM flags ORDER BY key').all().map(r=>r.key).join(',');if(keys!=='opened,saved')throw Error('Expected one first open and one first save');db.close();" "$settings"
        if ($LASTEXITCODE) {throw 'Missing profile counters'}
        'Verified automatic first open and first save across restart'
    }
    foreach ($file in $files) {
        if ((Get-FileHash $file.FullName).Hash -ne (Get-FileHash (Join-Path $out $file.Name)).Hash) {throw 'Saved file changed after restart'}
    }
    Import-Parts
    (Find-AppControl 'save locally').GetCurrentPattern([Windows.Automation.TogglePattern]::Pattern).Toggle()
    Invoke-AppControl 'start processing'
    $null=Find-AppControl 'ready for download'
    $null=Find-AppControl 'save the ZIP before you quit or start over'
    Invoke-AppControl 'save ZIP'
    Close-AppWindow (Wait-Popup)
    $null=Find-AppControl 'save ZIP'
    Close-AppWindow $main
    $prompt=Wait-Popup
    if ([OwnedDialog]::GetDlgItem($prompt,7) -eq [IntPtr]::Zero) {throw 'Missing quit guard'}
    Send-WindowCommand $prompt 7
    $null=Find-AppControl 'save ZIP'
    'Cancelled save and declined quit. Unsaved export still available.'
    Close-AppWindow $main
    Send-WindowCommand (Wait-Popup) 6
    if (!$launcher.WaitForExit(16000) -or $launcher.ExitCode -or !$node.HasExited -or (Test-Path $tools)) {
        throw 'Incomplete shutdown'
    }
    "PASS. Synthetic output in $dir"
}
finally {
    if ($worker -and !$worker.HasExited) {
        $popup=[OwnedDialog]::Popup($main)
        if ($popup -ne [IntPtr]::Zero) {Close-AppWindow $popup}
        Close-AppWindow $main
        $popup=[OwnedDialog]::Popup($main)
        if ($popup -ne [IntPtr]::Zero -and [OwnedDialog]::GetDlgItem($popup,6) -ne [IntPtr]::Zero) {
            Send-WindowCommand $popup 6
        }
        $null=$launcher.WaitForExit(16000)
    }
}
