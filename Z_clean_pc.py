"""
Z_clean_pc.py - soft-refresh a long-running Windows PC without rebooting.

Steps:
  1. Kill hung (Not Responding) apps
  2. Trim RAM working set of every process
  3. Combine identical memory pages, flush modified + standby lists (needs admin)
  4. Delete temp files older than N days
  5. Flush DNS cache
  6. Optional: restart Explorer (--restart-explorer)
  Also: --kill-list chrome msedge  -> kill these programs by name
  Prints the top 5 memory-consuming programs before and after.

Usage (run from an Administrator terminal for full effect):
  python Z_clean_pc.py --dry-run
  python Z_clean_pc.py
  python Z_clean_pc.py --restart-explorer --kill-list chrome msedge

Requires: Windows, Python 3.8+, psutil (pip install psutil)
"""

import argparse
import ctypes
import os
import subprocess
import sys
import time
from collections import defaultdict
from ctypes import wintypes
from datetime import datetime

try:
    import psutil
except ImportError:
    sys.exit("psutil missing. Install it with:  pip install psutil")

if os.name != "nt":
    sys.exit("This script only runs on Windows.")

# Your important apps: never killed and hidden from the top 5 list.
# Edit freely (lowercase, without .exe).
IMPORTANT = {"orca", "lark", "node", "firefox", "zalo"}

# System / shell processes: never killed and hidden from the top 5 list.
PROTECTED = IMPORTANT | {
    "system", "idle", "registry", "smss", "csrss", "wininit", "winlogon", "services", "lsass",
    "svchost", "dwm", "fontdrvhost", "explorer", "powershell", "pwsh", "windowsterminal",
    "conhost", "sihost", "taskhostw", "ctfmon", "runtimebroker", "searchhost",
    "startmenuexperiencehost", "shellexperiencehost", "msmpeng", "nissrv",
    "securityhealthservice", "spoolsv", "audiodg", "python", "pythonw", "py",
    "claude", "orca", "codex", "node",
}

kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
user32 = ctypes.WinDLL("user32", use_last_error=True)
psapi = ctypes.WinDLL("psapi", use_last_error=True)
advapi32 = ctypes.WinDLL("advapi32", use_last_error=True)
shell32 = ctypes.WinDLL("shell32", use_last_error=True)
ntdll = ctypes.WinDLL("ntdll")

kernel32.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
kernel32.OpenProcess.restype = wintypes.HANDLE
kernel32.CloseHandle.argtypes = [wintypes.HANDLE]
kernel32.GetCurrentProcess.restype = wintypes.HANDLE
psapi.EmptyWorkingSet.argtypes = [wintypes.HANDLE]
psapi.EmptyWorkingSet.restype = wintypes.BOOL
# Without these prototypes ctypes passes handles as 32-bit ints, and the
# current-process pseudo-handle (-1 as an unsigned 64-bit value) overflows.
advapi32.OpenProcessToken.argtypes = [wintypes.HANDLE, wintypes.DWORD, ctypes.POINTER(wintypes.HANDLE)]
advapi32.OpenProcessToken.restype = wintypes.BOOL
advapi32.LookupPrivilegeValueW.argtypes = [wintypes.LPCWSTR, wintypes.LPCWSTR, ctypes.c_void_p]
advapi32.LookupPrivilegeValueW.restype = wintypes.BOOL
advapi32.AdjustTokenPrivileges.argtypes = [wintypes.HANDLE, wintypes.BOOL, ctypes.c_void_p, wintypes.DWORD, ctypes.c_void_p, ctypes.c_void_p]
advapi32.AdjustTokenPrivileges.restype = wintypes.BOOL
ntdll.NtSetSystemInformation.argtypes = [wintypes.ULONG, ctypes.c_void_p, wintypes.ULONG]
ntdll.NtSetSystemInformation.restype = wintypes.LONG

WNDENUMPROC = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
user32.EnumWindows.argtypes = [WNDENUMPROC, wintypes.LPARAM]
user32.IsWindowVisible.argtypes = [wintypes.HWND]
user32.IsHungAppWindow.argtypes = [wintypes.HWND]
user32.GetWindowThreadProcessId.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.DWORD)]


def say(msg):
    print(f"[{datetime.now():%H:%M:%S}] {msg}", flush=True)


def is_admin():
    try:
        return bool(shell32.IsUserAnAdmin())
    except Exception:
        return False


def base_name(name):
    name = (name or "").lower()
    return name[:-4] if name.endswith(".exe") else name


def free_ram_gb():
    return round(psutil.virtual_memory().available / 1024**3, 2)


def show_top5(title):
    groups = defaultdict(lambda: {"procs": 0, "ram": 0, "cpu": 0.0})
    for p in psutil.process_iter(["name", "memory_info", "cpu_times"]):
        info = p.info
        if not info["name"] or not info["memory_info"] or base_name(info["name"]) in PROTECTED:
            continue
        g = groups[info["name"]]
        g["procs"] += 1
        g["ram"] += info["memory_info"].rss
        if info["cpu_times"]:
            g["cpu"] += info["cpu_times"].user + info["cpu_times"].system
    top = sorted(groups.items(), key=lambda kv: kv[1]["ram"], reverse=True)[:5]

    print(f"\n{title}")
    print(f"  {'Program':<28}{'Procs':>6}{'RAM_MB':>9}{'CPU_sec':>10}")
    print(f"  {'-' * 27:<28}{'-----':>6}{'------':>9}{'-------':>10}")
    for name, g in top:
        print(f"  {name[:28]:<28}{g['procs']:>6}{g['ram'] // 1024**2:>9}{int(g['cpu']):>10}")
    print()


def kill_pid(pid, label, dry_run):
    try:
        p = psutil.Process(pid)
        say(f"   {label}: {p.name()} (PID {pid})")
        if not dry_run:
            p.kill()
    except psutil.Error as e:
        say(f"   could not kill PID {pid}: {e}")


def hung_app_pids():
    pids = set()

    @WNDENUMPROC
    def callback(hwnd, _):
        if user32.IsWindowVisible(hwnd) and user32.IsHungAppWindow(hwnd):
            pid = wintypes.DWORD()
            user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
            pids.add(pid.value)
        return True

    user32.EnumWindows(callback, 0)
    return pids


def step_hung_apps(dry_run):
    say("1/6 Hung apps")
    for pid in hung_app_pids():
        try:
            name = base_name(psutil.Process(pid).name())
        except psutil.Error:
            continue
        if name not in PROTECTED:
            kill_pid(pid, "hung", dry_run)


def step_kill_list(names, dry_run):
    wanted = {base_name(n) for n in names}
    for name in wanted & PROTECTED:
        say(f"   kill-list: {name} is protected, skipped")
    for p in psutil.process_iter(["name"]):
        if base_name(p.info["name"]) in wanted - PROTECTED:
            kill_pid(p.pid, "kill-list", dry_run)


def step_trim(dry_run):
    say("2/6 Trim process memory")
    if dry_run:
        return
    access = 0x0100 | 0x0400  # PROCESS_SET_QUOTA | PROCESS_QUERY_INFORMATION
    trimmed = 0
    for pid in psutil.pids():
        h = kernel32.OpenProcess(access, False, pid)
        if h:
            if psapi.EmptyWorkingSet(h):
                trimmed += 1
            kernel32.CloseHandle(h)
    say(f"   trimmed {trimmed} processes")


class LUID(ctypes.Structure):
    _fields_ = [("LowPart", wintypes.DWORD), ("HighPart", wintypes.LONG)]


class LUID_AND_ATTRIBUTES(ctypes.Structure):
    _fields_ = [("Luid", LUID), ("Attributes", wintypes.DWORD)]


class TOKEN_PRIVILEGES(ctypes.Structure):
    _fields_ = [("PrivilegeCount", wintypes.DWORD), ("Privileges", LUID_AND_ATTRIBUTES * 1)]


def enable_privilege(name):
    token = wintypes.HANDLE()
    # TOKEN_ADJUST_PRIVILEGES | TOKEN_QUERY
    if not advapi32.OpenProcessToken(kernel32.GetCurrentProcess(), 0x28, ctypes.byref(token)):
        return False
    try:
        luid = LUID()
        if not advapi32.LookupPrivilegeValueW(None, name, ctypes.byref(luid)):
            return False
        tp = TOKEN_PRIVILEGES(1, (LUID_AND_ATTRIBUTES * 1)(LUID_AND_ATTRIBUTES(luid, 2)))  # SE_PRIVILEGE_ENABLED
        advapi32.AdjustTokenPrivileges(token, False, ctypes.byref(tp), 0, None, None)
        return ctypes.get_last_error() == 0
    finally:
        kernel32.CloseHandle(token)


class MEMORY_COMBINE_INFORMATION_EX(ctypes.Structure):
    _fields_ = [("Handle", wintypes.HANDLE), ("PagesCombined", ctypes.c_size_t), ("Flags", wintypes.ULONG)]


def nt_status_text(status):
    return "ok" if status == 0 else f"failed (NTSTATUS 0x{status & 0xFFFFFFFF:08X})"


def memory_list_command(cmd):
    # SystemMemoryListInformation = 80
    # 3 = MemoryFlushModifiedList, 4 = MemoryPurgeStandbyList
    value = ctypes.c_int(cmd)
    return ntdll.NtSetSystemInformation(80, ctypes.byref(value), ctypes.sizeof(value))


def step_memory_lists(admin, dry_run):
    say("3/6 Memory lists: combine pages, flush modified, flush standby")
    if not admin:
        say("   skipped (needs Administrator)")
        return
    if dry_run:
        return
    if not enable_privilege("SeProfileSingleProcessPrivilege"):
        say("   could not enable privilege, skipped")
        return

    # Combine identical pages (Windows 10+), SystemCombinePhysicalMemoryInformation = 130
    info = MEMORY_COMBINE_INFORMATION_EX()
    status = ntdll.NtSetSystemInformation(130, ctypes.byref(info), ctypes.sizeof(info))
    if status == 0:
        say(f"   combine memory lists: ok, {info.PagesCombined * 4096 / 1024**2:.1f} MB combined")
    else:
        say(f"   combine memory lists: {nt_status_text(status)}")

    # Modified pages first (written to disk, become standby), then purge standby
    say(f"   modified page list: {nt_status_text(memory_list_command(3))}")
    say(f"   standby list: {nt_status_text(memory_list_command(4))}")


def step_temp(age_days, dry_run):
    say("4/6 Temp files")
    cutoff = time.time() - age_days * 86400
    dirs = {os.environ.get("TEMP", ""), r"C:\Windows\Temp"}
    freed = 0
    for d in filter(os.path.isdir, dirs):
        for root, _, files in os.walk(d):
            for f in files:
                path = os.path.join(root, f)
                try:
                    st = os.stat(path)
                    if st.st_mtime >= cutoff:
                        continue
                    if not dry_run:
                        os.remove(path)
                    freed += st.st_size
                except OSError:
                    pass  # in use or no permission
    say(f"   temp freed: {freed / 1024**2:.1f} MB")


def step_dns(dry_run):
    say("5/6 Flush DNS cache")
    if dry_run:
        return
    subprocess.run(["ipconfig", "/flushdns"], capture_output=True)


def step_explorer(enabled, dry_run):
    if not enabled:
        say("6/6 Explorer restart skipped (use --restart-explorer)")
        return
    say("6/6 Restart Explorer")
    if dry_run:
        return
    subprocess.run(["taskkill", "/f", "/im", "explorer.exe"], capture_output=True)
    time.sleep(2)
    if not any(base_name(p.info["name"]) == "explorer" for p in psutil.process_iter(["name"])):
        subprocess.Popen(["explorer.exe"])


def main():
    ap = argparse.ArgumentParser(description="Soft-refresh a long-running Windows PC without rebooting.")
    ap.add_argument("--dry-run", action="store_true", help="show what would happen, change nothing")
    ap.add_argument("--restart-explorer", action="store_true", help="restart Explorer (laggy taskbar/desktop)")
    ap.add_argument("--kill-list", nargs="*", default=[], metavar="NAME", help="programs to kill, e.g. chrome msedge")
    ap.add_argument("--temp-age-days", type=int, default=1, help="delete temp files older than this (default 1)")
    args = ap.parse_args()

    admin = is_admin()
    if not admin:
        print("WARNING: not running as Administrator: standby flush and some kills will be skipped.")

    show_top5("Top 5 memory-consuming programs (before cleanup, important + system apps excluded):")

    ram_before = free_ram_gb()
    up = time.time() - psutil.boot_time()
    say(f"Uptime: {int(up // 86400)}d {int(up % 86400 // 3600)}h | Free RAM: {ram_before} GB"
        + (" (DRY RUN)" if args.dry_run else ""))

    step_hung_apps(args.dry_run)
    step_kill_list(args.kill_list, args.dry_run)
    step_trim(args.dry_run)
    step_memory_lists(admin, args.dry_run)
    step_temp(args.temp_age_days, args.dry_run)
    step_dns(args.dry_run)
    step_explorer(args.restart_explorer, args.dry_run)

    note = "  (dry run: nothing was freed, any change is other apps' normal drift)" if args.dry_run else ""
    say(f"Done. Free RAM: {ram_before} GB -> {free_ram_gb()} GB{note}")
    show_top5("Top 5 memory-consuming programs (after cleanup, important + system apps excluded):")


if __name__ == "__main__":
    main()
