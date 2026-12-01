; LIRES installer - Inno Setup 6.3 or newer. Built by desktop\packaging\build.bat (do not run ISCC by hand
; before build.bat has produced build\pyinstaller\dist\LIRES and build\MicrosoftEdgeWebview2Setup.exe).
;
; Installs LIRES for the current user (no administrator prompt) and, in this order after copying the files:
;   1. the Microsoft Edge WebView2 Runtime, if it is missing (the engine of the LIRES window)
;   2. Ollama, if it is missing and the option is ticked (downloaded from ollama.com)
;   3. the AI model, if the option is ticked (LIRES.exe --prepare-model shows the download progress)
; The user's data (%LOCALAPPDATA%\LIRES) is kept on uninstall unless the user chooses to delete it.

#define AppVersion "1.0.0"
#define Root "..\.."

[Setup]
AppId={{6B8E2F4A-3C1D-4E7B-9A52-1F0C8D3E7A41}
AppName=LIRES
AppVersion={#AppVersion}
AppVerName=LIRES {#AppVersion}
AppPublisher=Ebrahim - ASU Graduation Project
AppComments=LLM-Based Intelligent Recruitment Evaluation System
DefaultDirName={localappdata}\Programs\LIRES
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
OutputDir={#Root}\dist-installer
OutputBaseFilename=LIRES-Setup-1.0.0
SetupIconFile=..\lires.ico
UninstallDisplayIcon={app}\LIRES.exe
UninstallDisplayName=LIRES
WizardStyle=modern
Compression=lzma2
SolidCompression=yes
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
CloseApplications=yes

[Tasks]
Name: "desktopicon"; Description: "Create a desktop shortcut"; GroupDescription: "Shortcuts:"
Name: "ollama"; Description: "Download and install Ollama (needed for AI scoring, about 1 GB)"; GroupDescription: "Requirements:"; Check: not OllamaInstalled
Name: "aimodel"; Description: "Download the AI model now (about 4.9 GB, setup will take longer)"; GroupDescription: "Requirements:"; Check: not ModelInstalled

[Files]
Source: "{#Root}\build\pyinstaller\dist\LIRES\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "{#Root}\build\MicrosoftEdgeWebview2Setup.exe"; DestDir: "{tmp}"; Flags: deleteafterinstall

[Icons]
Name: "{autoprograms}\LIRES"; Filename: "{app}\LIRES.exe"
Name: "{autodesktop}\LIRES"; Filename: "{app}\LIRES.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\LIRES.exe"; Description: "Start LIRES"; Flags: postinstall nowait skipifsilent

[UninstallRun]
; stop a running LIRES (and the backend and Ollama it started) so its files can be removed
Filename: "{sys}\taskkill.exe"; Parameters: "/IM LIRES.exe /T /F"; Flags: runhidden; RunOnceId: "StopLIRES"

[Code]
const
  WebView2Key = 'Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}';
  OllamaUrl = 'https://ollama.com/download/OllamaSetup.exe';

var
  DownloadPage: TDownloadWizardPage;
  OllamaDownloaded: Boolean;

function HasVersion(RootKey: Integer; SubKey: String): Boolean;
var
  V: String;
begin
  Result := RegQueryStringValue(RootKey, SubKey, 'pv', V) and (V <> '') and (V <> '0.0.0.0');
end;

function WebView2Installed: Boolean;
begin
  Result := HasVersion(HKLM, 'SOFTWARE\WOW6432Node\' + WebView2Key) or
            HasVersion(HKLM, 'SOFTWARE\' + WebView2Key) or
            HasVersion(HKCU, 'Software\' + WebView2Key);
end;

function OllamaInstalled: Boolean;
begin
  Result := FileExists(ExpandConstant('{localappdata}\Programs\Ollama\ollama.exe')) or
            FileExists(ExpandConstant('{commonpf64}\Ollama\ollama.exe'));
end;

function ModelInstalled: Boolean;
begin
  Result := FileExists(ExpandConstant('{%USERPROFILE}\.ollama\models\manifests\registry.ollama.ai\library\llama3.1\8b'));
end;

function OnDownloadProgress(const Url, FileName: String; const Progress, ProgressMax: Int64): Boolean;
begin
  Result := True;
end;

procedure InitializeWizard;
begin
  DownloadPage := CreateDownloadPage('Downloading Ollama', 'Please wait while Setup downloads Ollama (about 1 GB).',
                                     @OnDownloadProgress);
end;

function NextButtonClick(CurPageID: Integer): Boolean;
begin
  Result := True;
  if (CurPageID = wpReady) and WizardIsTaskSelected('ollama') then
  begin
    DownloadPage.Clear;
    DownloadPage.Add(OllamaUrl, 'OllamaSetup.exe', '');
    DownloadPage.Show;
    try
      try
        DownloadPage.Download;
        OllamaDownloaded := True;
      except
        if DownloadPage.AbortedByUser then
          Log('Ollama download cancelled by the user')
        else
          SuppressibleMsgBox('Ollama could not be downloaded. LIRES will work with rule-based scoring; ' +
                             'install Ollama later from ollama.com.' + #13#10#13#10 + GetExceptionMessage,
                             mbInformation, MB_OK, IDOK);
      end;
    finally
      DownloadPage.Hide;
    end;
  end;
end;

procedure SetStatus(const Text: String);
begin
  WizardForm.StatusLabel.Caption := Text;
end;

procedure CurStepChanged(CurStep: TSetupStep);
var
  ResultCode: Integer;
begin
  if CurStep <> ssPostInstall then
    Exit;
  // 1. the window engine
  if not WebView2Installed then
  begin
    SetStatus('Installing the Microsoft Edge WebView2 Runtime...');
    if not Exec(ExpandConstant('{tmp}\MicrosoftEdgeWebview2Setup.exe'), '/silent /install', '', SW_HIDE,
                ewWaitUntilTerminated, ResultCode) then
      Log('The WebView2 installer could not be started');
  end;
  // 2. the AI server
  if WizardIsTaskSelected('ollama') and OllamaDownloaded then
  begin
    SetStatus('Installing Ollama...');
    if not Exec(ExpandConstant('{tmp}\OllamaSetup.exe'), '/VERYSILENT /NORESTART /SUPPRESSMSGBOXES', '', SW_SHOW,
                ewWaitUntilTerminated, ResultCode) then
      Log('The Ollama installer could not be started');
  end;
  // 3. the AI model (LIRES shows the download progress in its own window)
  if WizardIsTaskSelected('aimodel') then
  begin
    SetStatus('Downloading the AI model... (see the LIRES window)');
    if not Exec(ExpandConstant('{app}\LIRES.exe'), '--prepare-model', '', SW_SHOW, ewWaitUntilTerminated,
                ResultCode) then
      Log('LIRES --prepare-model could not be started');
  end;
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var
  DataDir: String;
begin
  if CurUninstallStep = usPostUninstall then
  begin
    DataDir := ExpandConstant('{localappdata}\LIRES');
    if DirExists(DataDir) and
       (SuppressibleMsgBox('Also delete your LIRES data (settings, uploaded CVs, logs) in ' + DataDir + '?',
                           mbConfirmation, MB_YESNO or MB_DEFBUTTON2, IDNO) = IDYES) then
      DelTree(DataDir, True, True, True);
  end;
end;
