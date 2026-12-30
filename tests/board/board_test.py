"""Checks a real ESP32 over USB and Bluetooth. The lights change while it runs.

    python board_test.py COM6           Leaves the board's saved settings alone.
    python board_test.py COM6 --save    Also checks saving, which REPLACES the saved
                                        settings and pattern on the board.

Disconnect any phone or dashboard first: the light accepts one connection at a time.
The board restarts at the end, so it goes back to its saved settings.
"""

import argparse
import asyncio
import time

import serial
from bleak import BleakClient, BleakScanner
from bleak.exc import BleakError

NAME = "LED light"
TO_LIGHT = "6e400002-b5a3-f393-e0a9-e50e24dcca9e"
FROM_LIGHT = "6e400003-b5a3-f393-e0a9-e50e24dcca9e"
START_SECONDS = 3
CONNECTION_ATTEMPTS = 3
READINGS_PER_SECOND = 16.7
LONGEST_PATTERN = 48

failures = []


def check(name, passed, detail=""):
    print("ok  " if passed else "FAIL", name, "" if passed else detail)
    if not passed:
        failures.append(name)


class Board:
    """The board's USB connection."""

    def __init__(self, port):
        self.port = serial.Serial()
        self.port.port = port
        self.port.baudrate = 115200
        self.port.timeout = 0.1
        self.port.dtr = self.port.rts = False  # Otherwise opening the port may restart the board.
        self.port.open()

    def restart(self):
        self.port.rts = True
        time.sleep(0.1)
        self.port.rts = False
        time.sleep(START_SECONDS)
        return self.port.read(self.port.in_waiting).decode(errors="replace")

    def ask(self, command, wait=0.3):
        self.port.reset_input_buffer()
        self.port.write(f"{command}\n".encode())
        time.sleep(wait)
        return self.port.read(self.port.in_waiting).decode(errors="replace").strip()


def test_commands(board):
    check("starts", "Ready." in board.restart())
    check("lists every setting", board.ask("settings", 0.6).endswith("=end"))
    for command, expected in [
        ("on", "on, "),
        ("effect music", "music"),
        ("effect split", "split"),
        ("effect beats", "beats"),
        ("both 70", "odds 70, evens 70"),
        ("speed 2", "speed 2.0"),
    ]:
        reply = board.ask(command)
        check(command, expected in reply, reply)
    for command in ["fade 10", "glow 101", "basslow x", "effect disco", "step 100 50 50 wobble", "step 5 0 0 hold", "nonsense"]:
        reply = board.ask(command)
        check(f"rejects {command}", reply.startswith("Try:"), reply)


def test_pattern(board):
    for command in ["pattern new", "step 300 100 0 hold", "step 500 0 100 glide"]:
        reply = board.ask(command)
        check(f"{command} (no reply)", reply == "", reply)
    check("rejects a pattern with a missing step", board.ask("pattern done 3").startswith("Try:"))
    check("accepts a whole pattern", board.ask("pattern done 2").startswith("on, "))


def test_saving(board):
    board.ask("fade 600")
    check("saves", board.ask("save", 0.6) == "Saved")
    board.restart()
    check("settings survive a restart", "=fade 600.0" in board.ask("settings", 0.6))
    board.ask("fade 250")
    board.ask("save", 0.6)


async def test_bluetooth():
    device = await BleakScanner.find_device_by_name(NAME, timeout=20)
    check("found over Bluetooth", device is not None, "Is a phone still connected to it?")
    if device is None:
        return
    for attempt in range(1, CONNECTION_ATTEMPTS + 1):
        try:
            async with BleakClient(device, timeout=15) as client:
                return await test_connection(client)
        except (BleakError, TimeoutError, OSError) as error:
            print(f"     connection attempt {attempt} failed: {type(error).__name__}")
    check("connects over Bluetooth", False)


async def test_connection(client):
    received = bytearray()

    async def send(command):
        await client.write_gatt_char(TO_LIGHT, command.encode(), response=True)

    await client.start_notify(FROM_LIGHT, lambda _, data: received.extend(data))
    await send("settings")
    await asyncio.sleep(1)
    check("sends settings over Bluetooth", b"=end" in received)

    await send("pattern new")
    for step in range(LONGEST_PATTERN):
        await send(f"step 100 {step * 2} {100 - step * 2} glide")
    received.clear()
    await send(f"pattern done {LONGEST_PATTERN}")
    await asyncio.sleep(0.6)
    check("accepts the longest pattern", received.startswith(b"on, "), bytes(received[:60]))

    await send("effect pattern")
    await send("live on")
    await asyncio.sleep(0.6)
    received.clear()
    started = time.monotonic()
    await asyncio.sleep(6)
    seconds = time.monotonic() - started
    readings = [line.split() for line in received.decode(errors="replace").split("\n") if line.startswith("~")]
    readings = [reading for reading in readings if len(reading) == 6]
    rate = len(readings) / seconds
    check("sends steady live readings", abs(rate - READINGS_PER_SECOND) < 1.5, f"{rate:.1f} a second")
    odds = [int(reading[2]) for reading in readings]
    check("plays the pattern", bool(odds) and max(odds) - min(odds) > 30, odds[:20])
    if readings:
        print(f"     microphone rests at {readings[-1][5]} mV (1000 to 2000 is good)")


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("port", help="for example COM6")
    parser.add_argument("--save", action="store_true", help="also check saving; replaces what is saved on the board")
    options = parser.parse_args()

    board = Board(options.port)
    try:
        test_commands(board)
        test_pattern(board)
        if options.save:
            test_saving(board)
        asyncio.run(test_bluetooth())
    finally:
        board.restart()
    print(f"{len(failures)} FAILED" if failures else "ALL PASSED")
    raise SystemExit(bool(failures))


if __name__ == "__main__":
    main()
