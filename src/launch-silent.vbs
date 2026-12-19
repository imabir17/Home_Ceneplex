' Starts the Home Cineplex background supervisor with no visible window.
' Location-independent: works from wherever this folder lives.
Set fso = CreateObject("Scripting.FileSystemObject")
root = fso.GetParentFolderName(fso.GetParentFolderName(WScript.ScriptFullName))
Set sh = CreateObject("WScript.Shell")
sh.CurrentDirectory = root
sh.Run "cmd /c node """ & root & "\src\daemon.js""", 0, False
