const io = require("socket.io")(3001, { cors: { origin: "*" } });

const rooms = {};
const PHASE_TIME = { night: 30, day: 45 };
const ROLES = ["Mafia", "Doctor", "Detective", "Villager"];

io.on("connection", socket => {

  socket.on("join", ({ name, room }) => {
    socket.join(room);
    if (!rooms[room]) {
      rooms[room] = { players: [], phase: "lobby", votes: {}, actions: {} };
    }

    rooms[room].players.push({
      id: socket.id,
      name,
      alive: true,
      role: null
    });

    io.to(room).emit("players", rooms[room].players);
  });

  socket.on("start", room => {
    const r = rooms[room];
    r.players.forEach((p, i) => {
      p.role = ROLES[i % ROLES.length];
      io.to(p.id).emit("role", p.role);
    });
    startPhase(room, "night");
  });

  socket.on("action", ({ room, target }) => {
    const r = rooms[room];
    const actor = r.players.find(p => p.id === socket.id);
    if (!actor || !actor.alive) return;
    r.actions[actor.role] = target;
  });

  socket.on("vote", ({ room, target }) => {
    const r = rooms[room];
    r.votes[target] = (r.votes[target] || 0) + 1;
  });

  socket.on("mafiaChat", ({ room, message }) => {
    const r = rooms[room];
    const sender = r.players.find(p => p.id === socket.id);
    if (sender.role === "Mafia") {
      r.players.filter(p => p.role === "Mafia").forEach(m =>
        io.to(m.id).emit("mafiaChat", `${sender.name}: ${message}`)
      );
    }
  });

  function startPhase(room, phase) {
    const r = rooms[room];
    r.phase = phase;
    r.votes = {};
    r.actions = {};

    io.to(room).emit("phase", { phase, time: PHASE_TIME[phase] });
    io.to(room).emit("log", `🔁 ${phase.toUpperCase()} started`);

    setTimeout(() => resolvePhase(room), PHASE_TIME[phase] * 1000);
  }

  function resolvePhase(room) {
    const r = rooms[room];

    if (r.phase === "night") {
      const kill = r.actions.Mafia;
      const save = r.actions.Doctor;

      if (kill && kill !== save) {
        const victim = r.players.find(p => p.id === kill);
        if (victim) victim.alive = false;
      }

      startPhase(room, "day");
    } else {
      const voted = Object.entries(r.votes).sort((a, b) => b[1] - a[1])[0];
      if (voted) {
        const victim = r.players.find(p => p.id === voted[0]);
        if (victim) victim.alive = false;
      }

      io.to(room).emit("players", r.players);

      if (checkWin(room)) return;
      startPhase(room, "night");
    }

    io.to(room).emit("players", r.players);
  }

  function checkWin(room) {
    const r = rooms[room];
    const mafia = r.players.filter(p => p.alive && p.role === "Mafia").length;
    const others = r.players.filter(p => p.alive && p.role !== "Mafia").length;

    if (mafia === 0) {
      io.to(room).emit("log", "🏆 Villagers Win!");
      return true;
    }
    if (mafia >= others) {
      io.to(room).emit("log", "🏆 Mafia Wins!");
      return true;
    }
    return false;
  }
});
