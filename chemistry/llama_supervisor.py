"""Own a model subprocess in a Windows kill-on-close job; watch Electron's PID.

No server, service or model from another application is accessed or terminated.
"""
import ctypes,os,subprocess,sys,threading
from i18n import tr
from ctypes import wintypes

def main():
 parent=int(sys.argv[1]);args=sys.argv[2:]
 if not args:raise ValueError(tr('Modelllaufzeit fehlt.','Model runtime missing.'))
 if os.name!='nt':
  child=subprocess.Popen(args)
  def watch():
   import time
   while True:
    try:os.kill(parent,0)
    except OSError:child.terminate();return
    time.sleep(1)
  threading.Thread(target=watch,daemon=True).start();return child.wait()
 k=ctypes.WinDLL('kernel32',use_last_error=True)
 k.CreateJobObjectW.argtypes=[ctypes.c_void_p,wintypes.LPCWSTR];k.CreateJobObjectW.restype=wintypes.HANDLE
 k.OpenProcess.argtypes=[wintypes.DWORD,wintypes.BOOL,wintypes.DWORD];k.OpenProcess.restype=wintypes.HANDLE
 k.SetInformationJobObject.argtypes=[wintypes.HANDLE,ctypes.c_int,ctypes.c_void_p,wintypes.DWORD]
 k.AssignProcessToJobObject.argtypes=[wintypes.HANDLE,wintypes.HANDLE]
 k.WaitForSingleObject.argtypes=[wintypes.HANDLE,wintypes.DWORD]
 k.CloseHandle.argtypes=[wintypes.HANDLE]
 class BASIC(ctypes.Structure):
  _fields_=[('PerProcessUserTimeLimit',ctypes.c_longlong),('PerJobUserTimeLimit',ctypes.c_longlong),('LimitFlags',wintypes.DWORD),('MinimumWorkingSetSize',ctypes.c_size_t),('MaximumWorkingSetSize',ctypes.c_size_t),('ActiveProcessLimit',wintypes.DWORD),('Affinity',ctypes.c_size_t),('PriorityClass',wintypes.DWORD),('SchedulingClass',wintypes.DWORD)]
 class IO(ctypes.Structure):_fields_=[(n,ctypes.c_ulonglong) for n in ['ReadOperationCount','WriteOperationCount','OtherOperationCount','ReadTransferCount','WriteTransferCount','OtherTransferCount']]
 class EXTENDED(ctypes.Structure):_fields_=[('BasicLimitInformation',BASIC),('IoInfo',IO),('ProcessMemoryLimit',ctypes.c_size_t),('JobMemoryLimit',ctypes.c_size_t),('PeakProcessMemoryUsed',ctypes.c_size_t),('PeakJobMemoryUsed',ctypes.c_size_t)]
 job=k.CreateJobObjectW(None,None);info=EXTENDED();info.BasicLimitInformation.LimitFlags=0x2000
 if not job or not k.SetInformationJobObject(job,9,ctypes.byref(info),ctypes.sizeof(info)):raise ctypes.WinError(ctypes.get_last_error())
 handle=k.OpenProcess(0x100000,False,parent)
 if not handle:raise RuntimeError(tr('Das Hauptprogramm wurde bereits beendet.','The main program has already closed.'))
 child=subprocess.Popen(args,creationflags=subprocess.CREATE_NO_WINDOW)
 if not k.AssignProcessToJobObject(job,wintypes.HANDLE(int(child._handle))):
  child.kill();raise ctypes.WinError(ctypes.get_last_error())
 def watch():
  k.WaitForSingleObject(handle,0xffffffff)
  k.CloseHandle(job)
  os._exit(0)
 threading.Thread(target=watch,daemon=True).start()
 code=child.wait();k.CloseHandle(handle);k.CloseHandle(job);return code

if __name__=='__main__':
 try:sys.exit(main())
 except Exception as error:print(str(error),file=sys.stderr);sys.exit(1)
