Option Explicit
Dim fso, shell, scriptDir, launcherPath, errCode
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")
scriptDir = fso.GetParentFolderName(WScript.ScriptFullName)
launcherPath = fso.BuildPath(scriptDir, "launcher.mjs")

On Error Resume Next
shell.Run "node """ & launcherPath & """ start --notify", 0, False
errCode = Err.Number
On Error GoTo 0

If errCode <> 0 Then
  MsgBox "Unable to run Node.js (node). Please check your PATH environment variable.", 16, "fk-prototype"
End If
