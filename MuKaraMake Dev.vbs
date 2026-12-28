' MuKaraMake dev launcher: opens the app straight from the source, no build.
' The shortcut "MuKaraMake Dev.lnk" starts this file. Log: %TEMP%\mukaramake-dev.log
Option Explicit
Dim fso, shell, root, log
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")
root = fso.GetParentFolderName(WScript.ScriptFullName)
shell.CurrentDirectory = root
log = shell.ExpandEnvironmentStrings("%TEMP%") & "\mukaramake-dev.log"
shell.Run "cmd /c node scripts\dev.mjs > """ & log & """ 2>&1", 0, False
