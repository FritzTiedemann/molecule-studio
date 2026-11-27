; Add-on installer: Molecule Studio KI-Reaktionsmodelle (FlowER reaction prediction + ONNX precursor search).
; Built by scripts/build-ml-addon.ps1, which stages the files and passes STAGE, OUT and VERSION.
; Molecule Studio finds the models in %LOCALAPPDATA%\Programs\Molecule Studio KI-Reaktionsmodelle\runtime
; (see mlModelRoot() in desktop/main.cjs). Keep the folder name in step with ML_PACKAGE_NAME there.
Unicode true
!include "MUI2.nsh"

!define NAME "Molecule Studio KI-Reaktionsmodelle"
!define REGKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\MoleculeStudioKIReaktionsmodelle"

Name "${NAME}"
OutFile "${OUT}"
InstallDir "$LOCALAPPDATA\Programs\${NAME}"
RequestExecutionLevel user
SetCompressor /SOLID lzma
SetCompressorDictSize 64
ManifestDPIAware true
BrandingText "Molecule Studio ${VERSION}"

!define MUI_ICON "${STAGE}\icon.ico"
!define MUI_UNICON "${STAGE}\icon.ico"
!define MUI_WELCOMEPAGE_TITLE "KI-Reaktionsmodelle für Molecule Studio"
!define MUI_WELCOMEPAGE_TEXT "Dieses Zusatzpaket installiert die lokalen KI-Modelle für die Reaktionsvorhersage (FlowER) und die Vorläufersuche (ONNX/RDChiral), etwa 530 MB.$\r$\n$\r$\nMolecule Studio funktioniert auch ohne dieses Paket. Der KI-Sprachassistent ist davon unabhängig und wird in den Einstellungen des Programms eingerichtet.$\r$\n$\r$\nBitte Molecule Studio vor der Installation schließen."
!define MUI_FINISHPAGE_TEXT "Die KI-Reaktionsmodelle sind installiert. Beim nächsten Start von Molecule Studio stehen sie zur Verfügung."

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_LICENSE "${STAGE}\LIZENZEN.txt"
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "German"

Section "KI-Reaktionsmodelle" Main
  SectionIn RO
  ; A previous version is replaced completely.
  RMDir /r "$INSTDIR\runtime"
  SetOutPath "$INSTDIR\runtime"
  File /r "${STAGE}\runtime\*.*"
  SetOutPath "$INSTDIR"
  File "${STAGE}\LIZENZEN.txt"
  File "${STAGE}\icon.ico"
  ; File list with checksums: the program updates the add-on piece by piece (desktop/components.cjs).
  File "${STAGE}\ml-manifest.json"
  WriteUninstaller "$INSTDIR\Deinstallieren.exe"
  WriteRegStr HKCU "${REGKEY}" "DisplayName" "${NAME}"
  WriteRegStr HKCU "${REGKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${REGKEY}" "Publisher" "Molecule Studio"
  WriteRegStr HKCU "${REGKEY}" "DisplayIcon" "$INSTDIR\icon.ico"
  WriteRegStr HKCU "${REGKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${REGKEY}" "UninstallString" '"$INSTDIR\Deinstallieren.exe"'
  WriteRegDWORD HKCU "${REGKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${REGKEY}" "NoRepair" 1
  WriteRegDWORD HKCU "${REGKEY}" "EstimatedSize" ${SIZE_KB}
SectionEnd

Section "Uninstall"
  RMDir /r "$INSTDIR\runtime"
  Delete "$INSTDIR\LIZENZEN.txt"
  Delete "$INSTDIR\icon.ico"
  Delete "$INSTDIR\ml-manifest.json"
  Delete "$INSTDIR\Deinstallieren.exe"
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "${REGKEY}"
SectionEnd
