' Mo cua so Bi, khong hien cua so den. Tham so 1 (tuy chon): thu muc du lieu.
Set sh = CreateObject("WScript.Shell")
Set fs = CreateObject("Scripting.FileSystemObject")
root = fs.GetParentFolderName(fs.GetParentFolderName(WScript.ScriptFullName))
sh.CurrentDirectory = root
cmd = "node ""bi\app.mjs"""
If WScript.Arguments.Count > 0 Then cmd = cmd & " --data """ & WScript.Arguments(0) & """"
sh.Run cmd, 0, False
