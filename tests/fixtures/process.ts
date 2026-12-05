const [mode, marker] = process.argv.slice(2);

switch (mode) {
  case "pipe":
    console.log(`stdout ${await Bun.stdin.text()}`);
    console.error("stderr á");
    process.exitCode = 7;
    break;
  case "overflow":
    console.log("á".repeat(8192));
    await Bun.sleep(2000);
    break;
  case "wait":
    await Bun.sleep(2000);
    break;
  case "descendant":
    if (!marker) throw new Error("Falta la ruta del marcador.");
    await Bun.sleep(3500);
    await Bun.write(marker, "Descendiente en ejecución tras cancelar al padre.");
    break;
  case "tree": {
    if (!marker) throw new Error("Falta la ruta del marcador.");
    const descendant = Bun.spawn([process.execPath, import.meta.path, "descendant", marker], {
      stdin: "ignore", stdout: "ignore", stderr: "ignore",
    });
    console.log(`child:${descendant.pid}`);
    await descendant.exited;
    break;
  }
  case "orphan":
  case "orphan-pipe": {
    if (!marker) throw new Error("Falta la ruta del marcador.");
    const stream = mode === "orphan-pipe" ? "inherit" : "ignore";
    const descendant = Bun.spawn([process.execPath, import.meta.path, "descendant", marker], {
      stdin: "ignore", stdout: stream, stderr: stream,
    });
    descendant.unref();
    process.stdout.write(`child:${descendant.pid}\n`, () => process.exit(0));
    break;
  }
  case "pty": {
    if (!process.stdout.isTTY || !process.stdin.isTTY) throw new Error("La prueba requiere una PTY.");
    const deadline = setTimeout(() => process.exit(124), 7500);
    process.stdin.setRawMode(true);
    process.stdin.on("data", (data: Buffer) => {
      for (const byte of data) {
        if (byte === 3) {
          process.stdout.write("CONTROL_C\n", () => {
            clearTimeout(deadline);
            process.stdin.setRawMode(false);
            process.stdin.pause();
            process.exitCode = 130;
          });
        }
        if (byte === 114 || byte === 120) {
          const [cols, rows] = process.stdout.getWindowSize();
          process.stdout.write(`SIZE=${cols}x${rows}\n`);
        }
      }
    });
    process.stdout.write("\x1b[32mREADY ñ\x1b[0m\n");
    break;
  }
  default:
    throw new Error("Modo de fixture desconocido.");
}
