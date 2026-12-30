Unicode true
!define VER "1.2.0"
Name "Jarvis"
OutFile "Jarvis-Setup.exe"
RequestExecutionLevel user
InstallDir "$LOCALAPPDATA\Programs\Jarvis"
SetCompressor lzma
Icon "icon.ico"
UninstallIcon "icon.ico"
AutoCloseWindow true
ShowInstDetails nevershow
ShowUninstDetails nevershow
BrandingText " "
XPStyle on
VIProductVersion "${VER}.0"
VIAddVersionKey ProductName "Jarvis"
VIAddVersionKey FileDescription "Jarvis Setup"
VIAddVersionKey CompanyName "DynaTheReal"
VIAddVersionKey LegalCopyright "DynaTheReal"
VIAddVersionKey FileVersion "${VER}"
!include LogicLib.nsh
Var IMG
!macro HideCtl id
  GetDlgItem $0 $HWNDPARENT ${id}
  ShowWindow $0 0
!macroend
Page instfiles "" InstShow
UninstPage uninstConfirm
UninstPage instfiles
Function .onInit
  System::Call 'kernel32::CreateMutex(p 0, i 0, t "JarvisSetupLaeuft") p .r1 ?e'
  Pop $R0
  ${If} $R0 != 0
    Abort
  ${EndIf}
  InitPluginsDir
  File "/oname=$PLUGINSDIR\bg.bmp" "bg.bmp"
FunctionEnd
Function .onGUIInit
  System::Call 'user32::SetWindowLong(p $HWNDPARENT, i -16, i 0x80000000)'
  System::Call 'user32::GetSystemMetrics(i 0) i .r1'
  System::Call 'user32::GetSystemMetrics(i 1) i .r2'
  IntOp $1 $1 - 560
  IntOp $1 $1 / 2
  IntOp $2 $2 - 320
  IntOp $2 $2 / 2
  System::Call 'user32::SetWindowPos(p $HWNDPARENT, p 0, i r1, i r2, i 560, i 320, i 0x24)'
  System::Call 'gdi32::CreateRoundRectRgn(i 0, i 0, i 561, i 321, i 44, i 44) p .r3'
  System::Call 'user32::SetWindowRgn(p $HWNDPARENT, p r3, i 1)'
  SetCtlColors $HWNDPARENT 0xFFFFFF 0x030914
  !insertmacro HideCtl 1
  !insertmacro HideCtl 2
  !insertmacro HideCtl 3
  !insertmacro HideCtl 1028
  !insertmacro HideCtl 1256
  !insertmacro HideCtl 1034
  !insertmacro HideCtl 1035
  !insertmacro HideCtl 1036
  !insertmacro HideCtl 1037
  !insertmacro HideCtl 1038
  !insertmacro HideCtl 1039
  !insertmacro HideCtl 1045
  !insertmacro HideCtl 1029
  !insertmacro HideCtl 1030
  !insertmacro HideCtl 1031
  !insertmacro HideCtl 103
  !insertmacro HideCtl 1046
FunctionEnd
Function InstShow
  FindWindow $4 "#32770" "" $HWNDPARENT
  System::Call 'user32::SetWindowPos(p r4, p 0, i 0, i 0, i 560, i 320, i 0x24)'
  SetCtlColors $4 0xFFFFFF 0x030914
  GetDlgItem $0 $4 1006
  ShowWindow $0 0
  GetDlgItem $0 $4 1016
  ShowWindow $0 0
  GetDlgItem $0 $4 1027
  ShowWindow $0 0
  GetDlgItem $0 $4 1031
  ShowWindow $0 0
  GetDlgItem $0 $4 1030
  ShowWindow $0 0
  GetDlgItem $0 $4 103
  ShowWindow $0 0
  System::Call 'user32::LoadImage(p 0, t "$PLUGINSDIR\bg.bmp", i 0, i 0, i 0, i 0x10) p .s'
  Pop $IMG
  System::Call 'user32::CreateWindowEx(i 0, t "STATIC", t "", i 0x5400000E, i 0, i 0, i 560, i 320, p r4, p 0, p 0, p 0) p .r5'
  SendMessage $5 0x172 0 $IMG
  GetDlgItem $6 $4 1004
  System::Call 'uxtheme::SetWindowTheme(p r6, w "", w "")'
  System::Call 'user32::SetWindowLong(p r6, i -20, i 0)'
  System::Call 'user32::GetWindowLong(p r6, i -16) i .r7'
  IntOp $7 $7 & 0xFF7FFFFF
  IntOp $7 $7 | 1
  System::Call 'user32::SetWindowLong(p r6, i -16, i r7)'
  SendMessage $6 0x409 0 0x00FF9D4C
  SendMessage $6 0x2001 0 0x00562C1B
  System::Call 'user32::SetWindowPos(p r6, p 0, i 44, i 206, i 472, i 6, i 0x64)'
FunctionEnd
Section
  SetDetailsPrint none
  nsExec::Exec 'taskkill /IM Jarvis.exe /F /T'
  Pop $0
  Sleep 500
  RMDir /r "$INSTDIR"
  SetOutPath "$INSTDIR"
  File /r "/home/claude/dt/stage/Jarvis/*.*"
  ${If} ${FileExists} "$INSTDIR\Jarvis.exe"
    ; Haze (und altes Nova) entfernen. Ihre Daten unter AppData bleiben als Sicherung liegen, Jarvis holt sich daraus die Keys.
    nsExec::Exec 'taskkill /IM Haze.exe /F /T'
    Pop $0
    nsExec::Exec 'taskkill /IM Nova.exe /F /T'
    Pop $0
    Sleep 700
    !macro RemoveOld n low
      ${If} ${FileExists} "$LOCALAPPDATA\Programs\${n}\${n}.exe"
        RMDir /r "$LOCALAPPDATA\Programs\${n}"
        ${If} ${FileExists} "$LOCALAPPDATA\Programs\${n}\*.*"
          Sleep 1500
          RMDir /r "$LOCALAPPDATA\Programs\${n}"
        ${EndIf}
      ${EndIf}
      Delete "$SMPROGRAMS\${n}.lnk"
      Delete "$DESKTOP\${n}.lnk"
      Delete "$SMSTARTUP\${n}.lnk"
      DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "${n}"
      DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "app.${low}.assistant"
      DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "electron.app.${n}"
      DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${n}"
    !macroend
    !insertmacro RemoveOld "Haze" "haze"
    !insertmacro RemoveOld "Nova" "nova"
  ${EndIf}
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortCut "$SMPROGRAMS\Jarvis.lnk" "$INSTDIR\Jarvis.exe"
  CreateShortCut "$DESKTOP\Jarvis.lnk" "$INSTDIR\Jarvis.exe"
  !define UN "Software\Microsoft\Windows\CurrentVersion\Uninstall\Jarvis"
  WriteRegStr HKCU "${UN}" "DisplayName" "Jarvis"
  WriteRegStr HKCU "${UN}" "DisplayVersion" "${VER}"
  WriteRegStr HKCU "${UN}" "Publisher" "DynaTheReal"
  WriteRegStr HKCU "${UN}" "DisplayIcon" "$INSTDIR\Jarvis.exe"
  WriteRegStr HKCU "${UN}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UN}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${UN}" "NoModify" 1
  WriteRegDWORD HKCU "${UN}" "NoRepair" 1
  SetOutPath "$PROFILE"
  Exec '"$INSTDIR\Jarvis.exe"'
SectionEnd
Section Uninstall
  nsExec::Exec 'taskkill /IM Jarvis.exe /F /T'
  Pop $0
  Sleep 700
  RMDir /r "$INSTDIR"
  Delete "$SMPROGRAMS\Jarvis.lnk"
  Delete "$DESKTOP\Jarvis.lnk"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Jarvis"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Jarvis"
SectionEnd
