Unicode true
ManifestDPIAware false
SetCompressor zlib
; zlib statt lzma: packt in 1 bis 2 Minuten statt 15
RequestExecutionLevel user
!include LogicLib.nsh
!include nsDialogs.nsh
!include WinMessages.nsh
!include WordFunc.nsh
Name "${NAME} ${VER}"
Caption "${NAME} Setup"
OutFile "${OUT}"
Icon "${ICO}"
UninstallIcon "${ICO}"
InstallDir "$LOCALAPPDATA\Programs\${NAME}"
BrandingText " "
AutoCloseWindow true
ShowInstDetails nevershow
ShowUninstDetails nevershow
VIProductVersion "${VER}.0"
VIAddVersionKey /LANG=1031 "ProductName" "${NAME}"
VIAddVersionKey /LANG=1031 "FileDescription" "${NAME} Setup"
VIAddVersionKey /LANG=1031 "FileVersion" "${VER}"
VIAddVersionKey /LANG=1031 "ProductVersion" "${VER}"
VIAddVersionKey /LANG=1031 "CompanyName" "DynaTheReal"
VIAddVersionKey /LANG=1031 "LegalCopyright" "DynaTheReal"
LoadLanguageFile "${NSISDIR}\Contrib\Language files\German.nlf"
!define RUN "Software\Microsoft\Windows\CurrentVersion\Run"
!define UNK "Software\Microsoft\Windows\CurrentVersion\Uninstall\${NAME}"
!ifdef TEILE
!define W 760
!define H 470
!define BX 456
!define BY 350
!define BW 252
!define BH 58
!define PX 52
!define PY 384
!define PW 656
!include "${TEILE}"
!else
!define W 620
!define H 420
!define BX 190
!define BY 314
!define BW 240
!define BH 52
!define PX 120
!define PY 338
!define PW 380
!endif
!include FileFunc.nsh
Var IMG
Var UPDT
Var BTN
Page custom pgStart
Page instfiles "" pgInst
UninstPage uninstConfirm
UninstPage instfiles

Function .onInit
  InitPluginsDir
  StrCpy $UPDT 0
  ${GetParameters} $R9
  ClearErrors
  ${GetOptions} $R9 "/UPDATE" $R8
  ${IfNot} ${Errors}
    StrCpy $UPDT 1
  ${EndIf}
  File "/oname=$PLUGINSDIR\a.bmp" "${BMPA}"
  File "/oname=$PLUGINSDIR\b.bmp" "${BMPB}"
  File "/oname=$PLUGINSDIR\k.bmp" "${BMPK}"
FunctionEnd
Function .onGUIInit
  ; Fenster genau so groß wie das Bild, mittig, ohne die alten Setup-Knöpfe
  System::Call "*(i 0, i 0, i ${W}, i ${H}) p .r1"
  System::Call "user32::GetWindowLong(p $HWNDPARENT, i -16) i .r2"
  System::Call "user32::AdjustWindowRect(p r1, i r2, i 0)"
  System::Call "*$1(i .r3, i .r4, i .r5, i .r6)"
  System::Free $1
  IntOp $5 $5 - $3
  IntOp $6 $6 - $4
  System::Call "user32::GetSystemMetrics(i 0) i .r7"
  System::Call "user32::GetSystemMetrics(i 1) i .r8"
  IntOp $7 $7 - $5
  IntOp $7 $7 / 2
  IntOp $8 $8 - $6
  IntOp $8 $8 / 2
  System::Call "user32::SetWindowPos(p $HWNDPARENT, p 0, i r7, i r8, i r5, i r6, i 0x14)"
  SetCtlColors $HWNDPARENT 0xF4F4F6 0x050608
  ; dunkle Titelleiste (Windows 10/11)
  System::Call "dwmapi::DwmSetWindowAttribute(p $HWNDPARENT, i 20, *i 1, i 4)"
  Call hideOld
FunctionEnd
Function hideOld
  !macro HIDE ID
    GetDlgItem $0 $HWNDPARENT ${ID}
    ShowWindow $0 0
  !macroend
  !insertmacro HIDE 1
  !insertmacro HIDE 2
  !insertmacro HIDE 3
  !insertmacro HIDE 1028
  !insertmacro HIDE 1034
  !insertmacro HIDE 1035
  !insertmacro HIDE 1036
  !insertmacro HIDE 1037
  !insertmacro HIDE 1038
  !insertmacro HIDE 1039
  !insertmacro HIDE 1045
  !insertmacro HIDE 1256
FunctionEnd
Function pgStart
  ${If} $UPDT == 1
    Abort
  ${EndIf}
  Call hideOld
  nsDialogs::Create 1018
  Pop $0
  System::Call "user32::SetWindowPos(p r0, p 0, i 0, i 0, i ${W}, i ${H}, i 0x14)"
  SetCtlColors $0 0xF4F4F6 0x050608
  ${NSD_CreateBitmap} 0 0 ${W} ${H} ""
  Pop $1
  ${NSD_SetImage} $1 "$PLUGINSDIR\a.bmp" $IMG
  ${NSD_CreateBitmap} ${BX} ${BY} ${BW} ${BH} ""
  Pop $2
  ${NSD_SetImage} $2 "$PLUGINSDIR\k.bmp" $BTN
  ${NSD_OnClick} $2 go
  System::Call "user32::SetWindowPos(p r2, p 0, i ${BX}, i ${BY}, i ${BW}, i ${BH}, i 0x10)"
  nsDialogs::Show
FunctionEnd
Function go
  SendMessage $HWNDPARENT ${WM_COMMAND} 1 0
FunctionEnd
Function pgInst
  Call hideOld
  FindWindow $0 "#32770" "" $HWNDPARENT
  System::Call "user32::SetWindowPos(p r0, p 0, i 0, i 0, i ${W}, i ${H}, i 0x14)"
  SetCtlColors $0 0xF4F4F6 0x050608
  GetDlgItem $1 $0 1016
  ShowWindow $1 0
  GetDlgItem $1 $0 1027
  ShowWindow $1 0
  GetDlgItem $1 $0 1030
  ShowWindow $1 0
  GetDlgItem $1 $0 1006
  ShowWindow $1 0
  GetDlgItem $1 $0 1038
  ShowWindow $1 0
  GetDlgItem $1 $0 1029
  ShowWindow $1 0
  System::Call "user32::CreateWindowEx(i 0, t 'STATIC', t '', i 0x5400000E, i 0, i 0, i ${W}, i ${H}, p r0, p 0, p 0, p 0) p .r2"
  System::Call "user32::LoadImage(p 0, t '$PLUGINSDIR\b.bmp', i 0, i 0, i 0, i 0x10) p .r3"
  SendMessage $2 0x172 0 $3
  GetDlgItem $1 $0 1004
  System::Call "uxtheme::SetWindowTheme(p r1, w ' ', w ' ')"
  System::Call "user32::GetWindowLong(p r1, i -20) i .r4"
  IntOp $4 $4 & 0xFFFDFCFE
  System::Call "user32::SetWindowLong(p r1, i -20, i r4)"
  System::Call "user32::GetWindowLong(p r1, i -16) i .r4"
  IntOp $4 $4 & 0xFF7FFFFF
  IntOp $4 $4 | 1
  System::Call "user32::SetWindowLong(p r1, i -16, i r4)"
  SendMessage $1 0x2001 0 0x261C16
  SendMessage $1 0x409 0 0xFF9658
  System::Call "user32::SetWindowPos(p r1, p 0, i ${PX}, i ${PY}, i ${PW}, i 8, i 0x30)"
FunctionEnd
!macro STOP
  nsExec::Exec 'taskkill /F /T /IM ${NAME}.exe'
  Pop $0
  Sleep 700
!macroend
!macro SCHREIB N
  FileOpen $R1 "$PLUGINSDIR\p.neu" w
  FileWrite $R1 "${N}"
  FileClose $R1
  Delete "$PLUGINSDIR\p.txt"
  Rename "$PLUGINSDIR\p.neu" "$PLUGINSDIR\p.txt"
!macroend
; Fortschritt an die Show geben. Ist sie zu sehen, verschwindet das kleine Fenster.
!macro STAND N
  !insertmacro SCHREIB ${N}
  ${If} $R2 != 1
  ${AndIf} ${FileExists} "$PLUGINSDIR\bereit"
    StrCpy $R2 1
    ShowWindow $HWNDPARENT 0
  ${EndIf}
!macroend
Section
  StrCpy $R2 0
  !insertmacro STOP
  RMDir /r "$INSTDIR\resources"
  SetOutPath "$INSTDIR"
  SetOverwrite try
  StrCpy $9 ""
  !ifdef DESKTOP
    !macro FROM N ID
      ${WordFind} "$EXEFILE" "${N}" "E+1{" $8
      IfErrors +2
      StrCpy $9 " --from=${ID}"
    !macroend
    ClearErrors
    !insertmacro FROM "Setup-Rewind" "rewind"
    ClearErrors
    !insertmacro FROM "Setup-Jarvis" "jarvis"
    ClearErrors
    !insertmacro FROM "Setup-GlassDrop" "glassdrop"
    ClearErrors
    !insertmacro FROM "Setup-GlassLink" "glasslink"
  !endif
  !ifdef TEILE
    !insertmacro TEILE_VOR
    ${IfNot} ${Silent}
      !insertmacro SCHREIB 2
      SetOutPath "$INSTDIR"
      ${If} $UPDT == 1
        StrCpy $9 "$9 --kurz"
      ${EndIf}
      Exec '"$INSTDIR\${NAME}.exe" "--setup-show=$PLUGINSDIR"$9'
    ${EndIf}
    !insertmacro TEILE_REST
    SetOutPath "$INSTDIR"
  !else
    File /r "${SRC}/*"
  !endif
  WriteUninstaller "$INSTDIR\${UNEXE}"
  CreateShortcut "$SMPROGRAMS\${NAME}.lnk" "$INSTDIR\${NAME}.exe"
  !ifdef DESKTOP
    CreateShortcut "$DESKTOP\${NAME}.lnk" "$INSTDIR\${NAME}.exe"
  !endif
  WriteRegStr HKCU "${UNK}" "DisplayName" "${NAME}"
  WriteRegStr HKCU "${UNK}" "DisplayVersion" "${VER}"
  WriteRegStr HKCU "${UNK}" "Publisher" "DynaTheReal"
  WriteRegStr HKCU "${UNK}" "DisplayIcon" "$INSTDIR\${NAME}.exe"
  WriteRegStr HKCU "${UNK}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNK}" "UninstallString" '"$INSTDIR\${UNEXE}"'
  WriteRegStr HKCU "${UNK}" "QuietUninstallString" '"$INSTDIR\${UNEXE}" /S'
  WriteRegDWORD HKCU "${UNK}" "NoModify" 1
  WriteRegDWORD HKCU "${UNK}" "NoRepair" 1
  WriteRegDWORD HKCU "${UNK}" "EstimatedSize" ${KB}
  ; "DynaTools-Setup-Rewind.exe" von der Rewind-Website: DynaTools startet mit der Einrichtung von Rewind
  ${If} ${Silent}
    ; stilles Update aus der App heraus: danach unsichtbar wieder starten
    ${GetParameters} $8
    ClearErrors
    ${GetOptions} $8 "/NEUSTART" $7
    ${IfNot} ${Errors}
      Exec '"$INSTDIR\${NAME}.exe" --hidden'
    ${EndIf}
  ${Else}
    StrCpy $R4 0
    !ifdef TEILE
      !insertmacro STAND 100
      ; bis zu 8 Sekunden warten, bis die Show übernommen hat. Sie startet dann die App.
      ${For} $R3 1 40
        ${If} ${FileExists} "$PLUGINSDIR\gelesen"
          StrCpy $R4 1
          ${ExitFor}
        ${EndIf}
        Sleep 200
      ${Next}
    !endif
    ${If} $R4 != 1
      nsExec::Exec 'taskkill /F /IM ${NAME}.exe'
      Pop $0
      Exec '"$INSTDIR\${NAME}.exe"$9'
    ${EndIf}
  ${EndIf}
SectionEnd
Section Uninstall
  !insertmacro STOP
  DeleteRegValue HKCU "${RUN}" "${NAME}"
  !ifdef RUNX
    DeleteRegValue HKCU "${RUN}" "${RUNX}"
    nsExec::Exec 'netsh advfirewall firewall delete rule name=${NAME}'
    Pop $0
  !endif
  nsExec::Exec 'schtasks /Delete /TN "${NAME} Autostart" /F'
  Pop $0
  DeleteRegKey HKCU "${UNK}"
  Delete "$SMPROGRAMS\${NAME}.lnk"
  Delete "$DESKTOP\${NAME}.lnk"
  SetOutPath "$TEMP"
  RMDir /r "$INSTDIR\resources"
  RMDir /r "$INSTDIR\locales"
  Delete "$INSTDIR\*.*"
  RMDir "$INSTDIR"
SectionEnd
