"""Host metrics collection using psutil.

All values reported here are measured on the machine (or container) running the
backend. Nothing is simulated.
"""

from __future__ import annotations

import os
import platform
import socket
import sys
import threading
import time
from collections import deque
from datetime import UTC, datetime, timedelta

import psutil

from app.models import (
    DiskPartition,
    MetricPoint,
    SystemInfo,
    SystemSnapshot,
)


class SystemCollector:
    """Samples host metrics and keeps a bounded in-memory history."""

    def __init__(self, disk_path: str, history_size: int = 720) -> None:
        self.disk_path = disk_path if os.path.exists(disk_path) else os.path.abspath(os.sep)
        self.history: deque[SystemSnapshot] = deque(maxlen=history_size)
        self._last_net: tuple[float, int, int] | None = None
        # Samples may be taken from the sampler thread and from request handlers;
        # the lock keeps the history in timestamp order and network deltas sane.
        self._lock = threading.Lock()
        # Prime psutil's CPU counters so the first real sample is meaningful.
        psutil.cpu_percent(interval=None)
        psutil.cpu_percent(interval=None, percpu=True)

    # ------------------------------------------------------------------ #

    @staticmethod
    def boot_time() -> datetime:
        return datetime.fromtimestamp(psutil.boot_time(), tz=UTC)

    @staticmethod
    def uptime_seconds() -> float:
        return max(0.0, time.time() - psutil.boot_time())

    def _network_rates(self) -> tuple[float, float]:
        counters = psutil.net_io_counters()
        now = time.monotonic()
        if counters is None:
            return 0.0, 0.0
        previous = self._last_net
        self._last_net = (now, counters.bytes_sent, counters.bytes_recv)
        if previous is None:
            return 0.0, 0.0
        elapsed = now - previous[0]
        if elapsed <= 0:
            return 0.0, 0.0
        sent = max(0, counters.bytes_sent - previous[1]) / elapsed
        recv = max(0, counters.bytes_recv - previous[2]) / elapsed
        return sent, recv

    @staticmethod
    def _load_average() -> list[float] | None:
        try:
            return [round(v, 2) for v in psutil.getloadavg()]
        except (AttributeError, OSError, RuntimeError):
            # Not available on every platform (e.g. Windows without perf counters).
            return None

    @staticmethod
    def _swap_percent() -> float | None:
        try:
            return round(psutil.swap_memory().percent, 2)
        except (OSError, RuntimeError):
            # psutil relies on performance counters on Windows, which can be disabled.
            return None

    def sample(self) -> SystemSnapshot:
        """Take a measurement and append it to the history buffer (thread-safe)."""
        with self._lock:
            return self._sample_locked()

    def _sample_locked(self) -> SystemSnapshot:
        if not self.history:
            # The first reading needs a real measurement window: psutil reports
            # utilisation since the previous call, which was only just primed.
            per_core = psutil.cpu_percent(interval=0.3, percpu=True)
            cpu = psutil.cpu_percent(interval=None)
        else:
            cpu = psutil.cpu_percent(interval=None)
            per_core = psutil.cpu_percent(interval=None, percpu=True)
        mem = psutil.virtual_memory()
        disk = psutil.disk_usage(self.disk_path)
        sent, recv = self._network_rates()

        snapshot = SystemSnapshot(
            timestamp=datetime.now(UTC),
            cpu_percent=round(cpu, 2),
            cpu_per_core=[round(c, 2) for c in per_core],
            memory_percent=round(mem.percent, 2),
            memory_used_bytes=mem.total - mem.available,
            memory_total_bytes=mem.total,
            memory_available_bytes=mem.available,
            swap_percent=self._swap_percent(),
            disk_percent=round(disk.percent, 2),
            disk_used_bytes=disk.used,
            disk_total_bytes=disk.total,
            network_sent_bytes_per_sec=round(sent, 2),
            network_recv_bytes_per_sec=round(recv, 2),
            load_average=self._load_average(),
            process_count=len(psutil.pids()),
        )
        self.history.append(snapshot)
        return snapshot

    def latest(self) -> SystemSnapshot:
        if not self.history:
            return self.sample()
        return self.history[-1]

    def points(self, window_seconds: float | None = None) -> list[MetricPoint]:
        snapshots = list(self.history)
        if window_seconds is not None:
            cutoff = datetime.now(UTC) - timedelta(seconds=window_seconds)
            snapshots = [s for s in snapshots if s.timestamp >= cutoff]
        return [
            MetricPoint(
                timestamp=s.timestamp,
                cpu_percent=s.cpu_percent,
                memory_percent=s.memory_percent,
                disk_percent=s.disk_percent,
                network_sent_bytes_per_sec=s.network_sent_bytes_per_sec,
                network_recv_bytes_per_sec=s.network_recv_bytes_per_sec,
            )
            for s in snapshots
        ]

    @staticmethod
    def partitions() -> list[DiskPartition]:
        result: list[DiskPartition] = []
        seen: set[str] = set()
        for part in psutil.disk_partitions(all=False):
            if part.mountpoint in seen or "cdrom" in part.opts:
                continue
            try:
                usage = psutil.disk_usage(part.mountpoint)
            except (PermissionError, OSError):
                continue
            seen.add(part.mountpoint)
            result.append(
                DiskPartition(
                    mountpoint=part.mountpoint,
                    device=part.device,
                    fstype=part.fstype,
                    total_bytes=usage.total,
                    used_bytes=usage.used,
                    free_bytes=usage.free,
                    percent=round(usage.percent, 2),
                )
            )
        return result

    def info(self) -> SystemInfo:
        return SystemInfo(
            hostname=socket.gethostname(),
            platform=platform.system(),
            platform_release=platform.release(),
            architecture=platform.machine(),
            python_version=sys.version.split()[0],
            cpu_count_logical=psutil.cpu_count(logical=True) or 1,
            cpu_count_physical=psutil.cpu_count(logical=False),
            boot_time=self.boot_time(),
            uptime_seconds=round(self.uptime_seconds(), 1),
        )
