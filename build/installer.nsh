!include "LogicLib.nsh"
!include "FileFunc.nsh"
Var StudioDataRoot
!ifndef BUILD_UNINSTALLER
Var StudioOldUser
Var StudioOldMachine
Var StudioRunId
!endif
Var StudioPreviousInventory
Var StudioBackupRoot
Var StudioInstallerCache
!ifndef MS_INSTALLER_CACHE_NAME
  !define MS_INSTALLER_CACHE_NAME "molecule-studio-updater"
!endif
!ifndef MS_INSTALL_MANIFEST
  !define MS_INSTALL_MANIFEST "${PROJECT_DIR}\build\install-manifest.json"
!endif

; A message in the installer's language (German 1031, otherwise English).
!macro StudioMessage de en
  ${If} $LANGUAGE == 1031
    MessageBox MB_OK|MB_ICONEXCLAMATION "${de}" /SD IDOK
  ${Else}
    MessageBox MB_OK|MB_ICONEXCLAMATION "${en}" /SD IDOK
  ${EndIf}
!macroend
!macro StudioCleanupFiles
  InitPluginsDir
  SetOutPath "$PLUGINSDIR"
  File /oname=StudioCleanup.ps1 "${PROJECT_DIR}\build\cleanup.ps1"
  File /oname=StudioInstallManifest.json "${MS_INSTALL_MANIFEST}"
!macroend
!macro StudioDataPath
  StrCpy $StudioInstallerCache ""
  !ifdef APP_INSTALLER_STORE_FILE
    StrCpy $StudioInstallerCache "$LOCALAPPDATA\${APP_INSTALLER_STORE_FILE}"
  !endif
  ReadEnvStr $StudioDataRoot "MOLECULE_STUDIO_UNINSTALL_DATA_ROOT"
  ${If} $StudioDataRoot == ""
    ReadEnvStr $StudioDataRoot "APPDATA"
    StrCpy $StudioDataRoot "$StudioDataRoot\Molecule Studio"
  ${EndIf}
!macroend
!macro StudioRunCleanup mode install
  nsExec::ExecToStack '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$PLUGINSDIR\StudioCleanup.ps1" -InstallRoot "${install}" -DataRoot "$StudioDataRoot" -Manifest "$PLUGINSDIR\StudioInstallManifest.json" -Mode "${mode}" -BackupRoot "$StudioBackupRoot" -InstallerCache "$StudioInstallerCache" -InstallerCacheName "${MS_INSTALLER_CACHE_NAME}" -PreviousInventory "$StudioPreviousInventory"'
  Pop $R0
  Pop $R1
  ${If} $R0 != 0
    !ifmacrodef StudioCleanupFailure
      !insertmacro StudioCleanupFailure
    !endif
    !insertmacro StudioMessage "Molecule Studio konnte die Dateibereinigung nicht abschliessen. Bitte das Programm und andere geoeffnete Dateien schliessen und erneut versuchen.$\r$\n$R1" "Molecule Studio could not finish cleaning up files. Please close the program and other open files and try again.$\r$\n$R1"
    SetErrorLevel 2
    Abort
  ${EndIf}
!macroend
!macro StudioBackup scope oldRoot
  ${If} ${oldRoot} != ""
    StrCpy $StudioPreviousInventory "$PLUGINSDIR\Studio-${scope}-inventory.json"
    StrCpy $StudioBackupRoot "$StudioDataRoot\upgrade-recovery\${scope}-$StudioRunId"
    !insertmacro StudioRunCleanup "backup" "${oldRoot}"
  ${EndIf}
!macroend
!macro StudioVerifyOld scope oldRoot
  ${If} ${oldRoot} != ""
    ${If} $R0 != 0
      !insertmacro StudioMessage "Die alte Molecule-Studio-Installation konnte nicht entfernt werden. Das Update wurde abgebrochen." "The old Molecule Studio installation could not be removed. The update was cancelled."
      SetErrorLevel 2
      Quit
    ${EndIf}
    StrCpy $StudioPreviousInventory "$PLUGINSDIR\Studio-${scope}-inventory.json"
    !insertmacro StudioRunCleanup "complete-upgrade" "${oldRoot}"
  ${EndIf}
!macroend
!macro customHeader
  !ifndef BUILD_UNINSTALLER
    Function StudioPrepareUpgrade
      !insertmacro StudioCleanupFiles
      !insertmacro StudioDataPath
      System::Call 'kernel32::GetCurrentProcessId() i.r0'
      StrCpy $StudioRunId $0
      ReadRegStr $StudioOldUser HKCU "${INSTALL_REGISTRY_KEY}" "InstallLocation"
      ${If} $installMode == "all"
        ReadRegStr $StudioOldMachine HKLM "${INSTALL_REGISTRY_KEY}" "InstallLocation"
        !insertmacro StudioBackup "machine" $StudioOldMachine
      ${EndIf}
      !insertmacro StudioBackup "user" $StudioOldUser
    FunctionEnd
  !endif
!macroend
!macro customInit
  ${If} ${Silent}
    Call StudioPrepareUpgrade
  ${EndIf}
!macroend
!macro customPageAfterChangeDir
  !define MUI_PAGE_CUSTOMFUNCTION_SHOW StudioPrepareUpgrade
!macroend
!macro customUnInstallCheck
  ${If} $installMode == "all"
    !insertmacro StudioVerifyOld "machine" $StudioOldMachine
  ${Else}
    !insertmacro StudioVerifyOld "user" $StudioOldUser
    !insertmacro StudioRunCleanup "prepare-install" "$INSTDIR"
  ${EndIf}
!macroend
!macro customUnInstallCheckCurrentUser
  !insertmacro StudioVerifyOld "user" $StudioOldUser
  !insertmacro StudioRunCleanup "prepare-install" "$INSTDIR"
!macroend
!macro StudioRestore scope oldRoot
  ${If} ${oldRoot} != ""
    StrCpy $StudioBackupRoot "$StudioDataRoot\upgrade-recovery\${scope}-$StudioRunId"
    !insertmacro StudioRunCleanup "restore" "$INSTDIR"
  ${EndIf}
!macroend
!macro customInstall
  ${If} $installMode == "all"
    !insertmacro StudioRestore "machine" $StudioOldMachine
  ${EndIf}
  !insertmacro StudioRestore "user" $StudioOldUser
  ; The application also writes this marker when it first starts.
  CreateDirectory "$StudioDataRoot"
  FileOpen $R0 "$StudioDataRoot\.molecule-studio-owner.json" w
  FileWrite $R0 '{$\"product$\":$\"org.moleculestudio.desktop$\"}'
  FileClose $R0
!macroend
!macro customRemoveFiles
  StrCpy $StudioBackupRoot ""
  StrCpy $StudioPreviousInventory ""
  !insertmacro StudioCleanupFiles
  !insertmacro StudioDataPath
  SetOutPath "$TEMP"
  ${If} ${isUpdated}
    !insertmacro StudioRunCleanup "update" "$INSTDIR"
  ${Else}
    !insertmacro StudioRunCleanup "full" "$INSTDIR"
  ${EndIf}
!macroend

; Wait in the native uninstaller instead of relying on a separate shell launcher.
!macro customUnInit
  ${GetParameters} $0
  ClearErrors
  ${GetOptions} $0 "/STUDIO_PID=" $1
  ${IfNot} ${Errors}
    System::Call 'kernel32::OpenProcess(i 0x100000, i 0, i r1) p.r2'
    ${If} $2 != 0
      System::Call 'kernel32::WaitForSingleObject(p r2, i 45000) i.r3'
      System::Call 'kernel32::CloseHandle(p r2)'
      ${If} $3 != 0
        !insertmacro StudioMessage "Molecule Studio wird noch geschlossen. Bitte kurz warten und die Deinstallation erneut starten." "Molecule Studio is still closing. Please wait a moment and start the uninstallation again."
        SetErrorLevel 2
        Quit
      ${EndIf}
    ${EndIf}
  ${EndIf}
!macroend
