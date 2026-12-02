/**
 * ============================================================================
 * APP.JS — CONEXIÓN CON APPS SCRIPT + NAVEGACIÓN, AGENDA, CONSULTA Y PANEL
 * ============================================================================
 */

let estadoApp = {
  citas: [],
  bloqueos: [],
  clientas: [],
  servicios: [],
  equipo: [],
  clientaActual: null,
  pinActivo: "",
  usuarioInterno: null
};

function obtenerHoyISO() {
  return new Date().toISOString().split("T")[0];
}

function obtenerApiUrl() {
  return (SALON_CONFIG.backend && SALON_CONFIG.backend.apiUrl
    ? String(SALON_CONFIG.backend.apiUrl).trim()
    : "");
}

function obtenerSalonId() {
  return (SALON_CONFIG.backend && SALON_CONFIG.backend.salonId
    ? String(SALON_CONFIG.backend.salonId).trim()
    : "aura-maria-01");
}

function tieneBackendConfigurado() {
  const url = obtenerApiUrl();
  return url.startsWith("http://") || url.startsWith("https://");
}

async function apiGet(paramsObj) {
  const baseUrl = obtenerApiUrl();
  const url = new URL(baseUrl);
  url.searchParams.set("salonId", obtenerSalonId());

  Object.entries(paramsObj || {}).forEach(([k, v]) => {
    if (v !== undefined && v !== null) {
      url.searchParams.set(k, String(v));
    }
  });

  const resp = await fetch(url.toString(), { method: "GET" });
  if (!resp.ok) {
    throw new Error("Error de conexión con el servidor (" + resp.status + ").");
  }
  return await resp.json();
}

async function apiPost(payloadObj) {
  const baseUrl = obtenerApiUrl();
  const body = Object.assign({ salonId: obtenerSalonId() }, payloadObj || {});

  // En Apps Script Web Apps, text/plain evita preflight CORS innecesario y llega limpio en e.postData.contents
  const resp = await fetch(baseUrl, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(body)
  });

  if (!resp.ok) {
    throw new Error("Error al enviar datos al servidor (" + resp.status + ").");
  }
  return await resp.json();
}

function formatearHoraMin(totalMin) {
  const h = String(Math.floor(totalMin / 60)).padStart(2, "0");
  const m = String(totalMin % 60).padStart(2, "0");
  return `${h}:${m}`;
}

function normalizarTelefono(numeroRaw) {
  return String(numeroRaw || "").replace(/\D/g, "");
}

function formatearWhatsappCol(numeroRaw) {
  let digitos = normalizarTelefono(numeroRaw);
  if (!digitos) return "";
  if (digitos.length === 10 && !digitos.startsWith("57")) {
    digitos = "57" + digitos;
  }
  return digitos;
}

function construirUrlWhatsappCita(cita, tipoMensaje) {
  const telefono = formatearWhatsappCol(cita.whatsapp);
  if (!telefono) return "";

  const salon = SALON_CONFIG.nombreNegocio || "el salón";
  const nombre = cita.clienta || "hola";
  const fecha = cita.fecha || "";
  const turno = cita.turno || "";
  const servicio = cita.servicio || "tu servicio";
  const especialista = cita.manicurista || "";

  let texto = "";

  if (tipoMensaje === "confirmar") {
    texto =
      `Hola ${nombre}, te escribimos de *${salon}* para confirmar tu cita de *${servicio}* ` +
      `el *${fecha}* en el turno *${turno}* con *${especialista}*. ` +
      `¿Nos confirmas si asistirás? ✨`;
  } else if (tipoMensaje === "recordar") {
    texto =
      `Hola ${nombre}, te recordamos tu cita en *${salon}* para *${servicio}* ` +
      `el *${fecha}* a las *${turno}* con *${especialista}*. ¡Te esperamos! 💅`;
  } else if (tipoMensaje === "cancelar") {
    texto =
      `Hola ${nombre}, te contactamos de *${salon}* respecto a tu cita del *${fecha}* ` +
      `(${turno} - ${servicio}), la cual figura como cancelada. Si deseas reagendar otro horario, escríbenos por aquí y con gusto te ayudamos.`;
  }

  return `https://wa.me/${telefono}?text=${encodeURIComponent(texto)}`;
}

async function abrirWhatsappCita(idCita, tipoMensaje) {
  const cita = estadoApp.citas.find(c => c.idCita === idCita);
  if (!cita) return;

  const url = construirUrlWhatsappCita(cita, tipoMensaje);
  if (!url) {
    alert("Esta cita no tiene un número de WhatsApp válido registrado.");
    return;
  }

  if (tipoMensaje === "cancelar" && cita.estado !== "Cancelada") {
    await cambiarEstado(idCita, "Cancelada");
  }

  window.open(url, "_blank", "noopener,noreferrer");
}

function navegarA(vista) {
  const secciones = {
    bienvenida: "viewBienvenida",
    registro: "viewRegistro",
    agendar: "viewAgendar",
    consulta: "viewConsulta",
    explorar: "viewExplorar",
    interno: "viewInterno"
  };

  Object.values(secciones).forEach(id => {
    document.getElementById(id).classList.add("hidden");
  });

  document.getElementById(secciones[vista] || "viewBienvenida").classList.remove("hidden");
  window.scrollTo({ top: 0, behavior: "smooth" });

  if (vista === "agendar") {
    if (estadoApp.clientaActual) {
      document.getElementById("inputNombre").value = estadoApp.clientaActual.nombre || "";
      document.getElementById("inputWhatsapp").value = estadoApp.clientaActual.whatsapp || "";
      if (estadoApp.clientaActual.nota) {
        document.getElementById("inputNota").value = estadoApp.clientaActual.nota;
      }
    }
    cargarTurnos();
  }
}

/* CONSULTA TU CITA */
async function buscarCitaCliente(event) {
  if (event) event.preventDefault();
  const entrada = document.getElementById("inputConsultaDato").value.trim();
  const cont = document.getElementById("resultadoConsultaCita");

  if (!entrada) {
    cont.innerHTML = '<p class="helper-txt">Escribe tu código de cita o tu número de WhatsApp completo.</p>';
    return;
  }

  const codigoBuscado = entrada.toUpperCase();
  const digitosBuscados = normalizarTelefono(entrada);
  const esCodigo = /^CIT-[A-Z0-9-]+$/i.test(entrada);

  if (!esCodigo && digitosBuscados.length < 10) {
    cont.innerHTML = `
      <div class="location-card" style="text-align:center;">
        <p><strong>Ingresa un código válido o tu WhatsApp completo (10 dígitos).</strong></p>
      </div>
    `;
    return;
  }

  let coincidencias = [];

  if (tieneBackendConfigurado()) {
    cont.innerHTML = '<p class="helper-txt">Consultando reserva...</p>';
    try {
      const res = await apiGet({ action: "consultarCita", dato: entrada });
      if (!res.ok) {
        cont.innerHTML = `
          <div class="location-card" style="text-align:center;">
            <p><strong>${res.error || "No fue posible realizar la consulta."}</strong></p>
          </div>
        `;
        return;
      }
      coincidencias = res.citas || [];
    } catch (err) {
      cont.innerHTML = `
        <div class="location-card" style="text-align:center;">
          <p><strong>No pudimos conectar con el servidor.</strong></p>
          <p class="helper-txt" style="margin-top:4px;">${err.message}</p>
        </div>
      `;
      return;
    }
  } else {
    coincidencias = estadoApp.citas
      .filter(c => {
        if (esCodigo) {
          return String(c.idCita || "").toUpperCase() === codigoBuscado;
        }
        return normalizarTelefono(c.whatsapp) === digitosBuscados;
      })
      .map(c => ({
        idCita: c.idCita,
        clienta: String(c.clienta || "Clienta").trim().split(/\s+/)[0],
        fecha: c.fecha,
        turno: c.turno,
        servicio: c.servicio,
        manicurista: c.manicurista,
        estado: c.estado
      }));
  }

  if (!coincidencias.length) {
    cont.innerHTML = `
      <div class="location-card" style="text-align:center;">
        <p><strong>No encontramos citas con ese dato.</strong></p>
        <p class="helper-txt" style="margin-top:4px;">Verifica tu código de cita o el número registrado.</p>
      </div>
    `;
    return;
  }

  const salonTel = formatearWhatsappCol(SALON_CONFIG.ubicacion.whatsappSalon);

  cont.innerHTML = coincidencias.map(c => {
    const cls = "st-" + String(c.estado || "Confirmada").replace(/\s+/g, "");
    const primerNombre = String(c.clienta || "Clienta").trim().split(/\s+/)[0];
    const msgAyuda = encodeURIComponent(
      `Hola ${SALON_CONFIG.nombreNegocio}, consulto mi cita ${c.idCita} del ${c.fecha} (${c.turno}).`
    );
    const linkAyuda = salonTel ? `https://wa.me/${salonTel}?text=${msgAyuda}` : "#";

    return `
      <div class="cita-card">
        <div class="cita-header-row">
          <div>
            <strong>${c.idCita}</strong> · <span style="color:var(--rose-deep); font-weight:700;">${primerNombre}</span>
          </div>
          <span class="status-badge ${cls}">${c.estado}</span>
        </div>
        <div style="margin-top:8px; font-size:0.86rem; line-height:1.55;">
          <div><strong>📅 Fecha:</strong> ${c.fecha}</div>
          <div><strong>⏰ Turno:</strong> ${c.turno}</div>
          <div><strong>💅 Servicio:</strong> ${c.servicio}</div>
          <div><strong>✨ Especialista:</strong> ${c.manicurista}</div>
        </div>
        <div class="cita-wa-actions">
          <a href="${linkAyuda}" target="_blank" rel="noopener noreferrer" class="btn-mini-book" style="text-decoration:none;">
            💬 Gestionar por WhatsApp
          </a>
        </div>
      </div>
    `;
  }).join("");
}

function switchExplorarTab(tab) {
  const tabs = ["servicios", "vip", "ubicacion"];
  tabs.forEach(t => {
    const cap = t.charAt(0).toUpperCase() + t.slice(1);
    document.getElementById("subtab" + cap).classList.toggle("active", t === tab);
    document.getElementById("panelTab" + cap).classList.toggle("hidden", t !== tab);
  });
}

function seleccionarServicioYAgendar(indiceServicio) {
  const sel = document.getElementById("selectServicio");
  sel.value = String(indiceServicio);
  navegarA("agendar");
  actualizarProgreso();
}

function inicializarDatosLocales() {
  const hoy = obtenerHoyISO();
  estadoApp.servicios = SALON_CONFIG.servicios.filter(s => s.activo);
  estadoApp.equipo = SALON_CONFIG.equipo.filter(u => u.activo);
  estadoApp.citas = SALON_CONFIG.citasIniciales.map(c => ({
    ...c,
    fecha: c.fecha || hoy
  }));
  estadoApp.bloqueos = [...SALON_CONFIG.bloqueosIniciales];
  estadoApp.clientas = [];

  estadoApp.citas.forEach(c => {
    registrarVisitaLocal(c.clienta, c.whatsapp, c.fecha, c.manicurista, c.nota, true);
  });
}

function registrarVisitaLocal(nombre, whatsapp, fecha, manicurista, nota, sumarVisita) {
  const telLimpio = normalizarTelefono(whatsapp);
  const existente = estadoApp.clientas.find(cl => normalizarTelefono(cl.whatsapp) === telLimpio);

  if (existente) {
    existente.nombre = nombre.trim();
    if (sumarVisita) {
      existente.visitas += 1;
      existente.ultimaVisita = fecha;
    }
    if (manicurista && manicurista !== "CUALQUIERA") {
      existente.habitual = manicurista;
    }
    if (nota) existente.nota = nota.trim();
    return existente;
  }

  const nueva = {
    nombre: nombre.trim(),
    whatsapp: whatsapp.trim(),
    visitas: sumarVisita ? 1 : 0,
    ultimaVisita: sumarVisita ? fecha : "Registrada",
    habitual: manicurista && manicurista !== "CUALQUIERA" ? manicurista : "Por definir",
    nota: nota ? nota.trim() : ""
  };
  estadoApp.clientas.push(nueva);
  return nueva;
}

function pintarServiciosYManicuristas() {
  const catCont = document.getElementById("catalogoCardsContainer");
  const selSrv = document.getElementById("selectServicio");
  catCont.innerHTML = "";
  selSrv.innerHTML = '<option value="">-- Elige tu servicio --</option>';

  estadoApp.servicios.forEach((s, idx) => {
    const opt = document.createElement("option");
    opt.value = idx;
    opt.textContent = `${s.nombre} — $${Number(s.precio).toLocaleString("es-CO")}`;
    selSrv.appendChild(opt);

    const item = document.createElement("div");
    item.className = "srv-item-card";
    item.innerHTML = `
      <div>
        <h4>${s.nombre}</h4>
        <p>${s.descripcion || ""}</p>
      </div>
      <div class="srv-right">
        <span class="srv-price-tag">$${Number(s.precio).toLocaleString("es-CO")}</span><br>
        <button type="button" class="btn-mini-book" style="margin-top:6px;" onclick="seleccionarServicioYAgendar(${idx})">Elegir</button>
      </div>
    `;
    catCont.appendChild(item);
  });

  const selRegManic = document.getElementById("regManicPreferida");
  selRegManic.innerHTML = '<option value="CUALQUIERA">Sin preferencia particular</option>';
  estadoApp.equipo
    .filter(u => u.rol === "Manicurista" && u.activo)
    .forEach(m => {
      const opt = document.createElement("option");
      opt.value = m.nombre;
      opt.textContent = `${m.nombre} (${m.especialidad})`;
      selRegManic.appendChild(opt);
    });

  renderManicuristasCards();
}

window.onload = async function() {
  const welcomeEl = document.getElementById("viewBienvenida");
  if (welcomeEl && SALON_CONFIG.imagenFondoBienvenida) {
    welcomeEl.style.backgroundImage = `url("${SALON_CONFIG.imagenFondoBienvenida}")`;
  }

  document.getElementById("brandMonogram").textContent = SALON_CONFIG.monograma;
  document.getElementById("brandTitle").textContent = SALON_CONFIG.nombreNegocio;
  document.getElementById("brandSubtitle").textContent = SALON_CONFIG.subtitulo;
  document.getElementById("welcomeHeading").textContent = SALON_CONFIG.bienvenidaTitulo;
  document.getElementById("welcomeTagline").textContent = SALON_CONFIG.bienvenidaFrase;
  document.getElementById("btnTresTitulo").textContent = SALON_CONFIG.botonTresTitulo;
  document.getElementById("btnTresSubtitulo").textContent = SALON_CONFIG.botonTresSubtitulo;

  document.getElementById("vipPremioTitulo").textContent =
    `¡${SALON_CONFIG.fidelidad.visitasParaPremio} Visitas = Beneficio Especial!`;
  document.getElementById("vipPremioDetalle").textContent = SALON_CONFIG.fidelidad.premioTexto;
  document.getElementById("vipCumpleDetalle").textContent = "🎂 " + SALON_CONFIG.fidelidad.beneficioCumple;

  const promosCont = document.getElementById("promosCardsContainer");
  promosCont.innerHTML = "";
  (SALON_CONFIG.promociones || []).forEach(p => {
    const card = document.createElement("div");
    card.className = "srv-item-card";
    card.innerHTML = `
      <div>
        <span class="vip-tag">${p.badge}</span>
        <h4>${p.titulo}</h4>
        <p>${p.detalle}</p>
      </div>
      <div class="srv-right">
        <span class="srv-price-tag">${p.etiquetaPrecio}</span><br>
        <button type="button" class="btn-mini-book" style="margin-top:6px;" onclick="navegarA('agendar')">Reservar</button>
      </div>
    `;
    promosCont.appendChild(card);
  });

  document.getElementById("lblDireccion").textContent = SALON_CONFIG.ubicacion.direccion;
  document.getElementById("lblCiudad").textContent = SALON_CONFIG.ubicacion.ciudad;
  document.getElementById("lblHorario").textContent = SALON_CONFIG.ubicacion.horarioTexto;
  document.getElementById("btnGoogleMaps").href = SALON_CONFIG.ubicacion.linkMaps;

  const waUrl = `https://wa.me/${SALON_CONFIG.ubicacion.whatsappSalon}?text=${encodeURIComponent(SALON_CONFIG.ubicacion.mensajeWhatsapp)}`;
  document.getElementById("btnWhatsappSalon").href = waUrl;

  const hoy = obtenerHoyISO();
  const inputFecha = document.getElementById("inputFecha");
  inputFecha.setAttribute("min", hoy);
  inputFecha.value = hoy;
  document.getElementById("inputFechaAdmin").value = hoy;

  inicializarDatosLocales();

  if (tieneBackendConfigurado()) {
    try {
      const data = await apiGet({ action: "init" });
      if (data && data.ok) {
        if (Array.isArray(data.servicios) && data.servicios.length) estadoApp.servicios = data.servicios;
        if (Array.isArray(data.equipo) && data.equipo.length) estadoApp.equipo = data.equipo;
        if (Array.isArray(data.citas)) estadoApp.citas = data.citas;
        if (Array.isArray(data.bloqueos)) estadoApp.bloqueos = data.bloqueos;
      }
    } catch (err) {
      console.warn("Usando datos locales iniciales por error en backend:", err.message);
    }
  }

  pintarServiciosYManicuristas();
  cargarTurnos();
};

/* REGISTRO DE CLIENTA */
document.getElementById("formRegistroClienta").addEventListener("submit", async function(e) {
  e.preventDefault();
  const nombre = document.getElementById("regNombre").value.trim();
  const whatsapp = document.getElementById("regWhatsapp").value.trim();
  const cumple = document.getElementById("regCumple").value.trim();
  const preferida = document.getElementById("regManicPreferida").value;
  const estilo = document.getElementById("regEstilo").value.trim();

  const notaCombinada = [cumple ? `Cumple: ${cumple}` : "", estilo].filter(Boolean).join(" · ");
  const perfil = registrarVisitaLocal(nombre, whatsapp, obtenerHoyISO(), preferida, notaCombinada, false);
  estadoApp.clientaActual = perfil;

  if (tieneBackendConfigurado()) {
    try {
      await apiPost({
        action: "registrarClienta",
        nombre: nombre,
        whatsapp: whatsapp,
        cumpleanos: cumple,
        especialista_preferida: preferida,
        estilo_favorito: estilo,
        fecha: obtenerHoyISO()
      });
    } catch (err) {
      console.warn("No se pudo sincronizar clienta con Sheets:", err.message);
    }
  }

  document.getElementById("registroConfirmBox").classList.remove("hidden");
  document.getElementById("registroResumenTxt").textContent =
    `Gracias ${nombre}. Tus datos quedaron listos para agendar más rápido.`;
});

/* AGENDAMIENTO */
function actualizarProgreso() {
  const srv = document.getElementById("selectServicio").value;
  const trn = document.getElementById("selectedTurno").value;
  document.getElementById("st2").classList.toggle("active", srv !== "");
  document.getElementById("st3").classList.toggle("active", trn !== "");
  document.getElementById("st4").classList.toggle("active", trn !== "");
}

function renderManicuristasCards() {
  const grid = document.getElementById("manicuristasGrid");
  grid.innerHTML = "";

  const cardAny = document.createElement("div");
  cardAny.className = "manic-card selected";
  cardAny.innerHTML = `
    <div class="avatar-circle">✨</div>
    <span class="manic-title">Cualquiera</span>
    <span class="manic-tag">Mayor disponibilidad</span>
  `;
  cardAny.onclick = function() { selectManicurista("CUALQUIERA", cardAny); };
  grid.appendChild(cardAny);

  estadoApp.equipo
    .filter(u => u.rol === "Manicurista" && u.activo)
    .forEach(m => {
      const card = document.createElement("div");
      card.className = "manic-card";
      card.innerHTML = `
        <div class="avatar-circle">${m.nombre.charAt(0).toUpperCase()}</div>
        <span class="manic-title">${m.nombre}</span>
        <span class="manic-tag">${m.especialidad}</span>
      `;
      card.onclick = function() { selectManicurista(m.nombre, card); };
      grid.appendChild(card);
    });
}

function selectManicurista(nombre, el) {
  document.querySelectorAll(".manic-card").forEach(c => c.classList.remove("selected"));
  el.classList.add("selected");
  document.getElementById("selectedManicurista").value = nombre;
  cargarTurnos();
}

function calcularTurnosDisponibles(fechaStr, manicElegida) {
  const activas = estadoApp.equipo
    .filter(u => u.rol === "Manicurista" && u.activo)
    .map(u => u.nombre);

  const dur = SALON_CONFIG.duracionTurnoMin;
  const resultado = [];

  SALON_CONFIG.franjas.forEach(franja => {
    for (let inicio = franja.inicioMin; inicio + dur <= franja.finMin; inicio += dur) {
      const fin = inicio + dur;
      const rango = `${formatearHoraMin(inicio)} - ${formatearHoraMin(fin)}`;

      const ocupadas = estadoApp.citas
        .filter(c => c.fecha === fechaStr && c.turno === rango && c.estado !== "Cancelada")
        .map(c => c.manicurista);

      const bloqueosTurno = estadoApp.bloqueos.filter(b =>
        b.fecha === fechaStr && (b.turno === "TODOS" || b.turno === rango)
      );
      const bloqueaTodas = bloqueosTurno.some(b => b.manicurista === "TODAS");
      const manicBloqueadas = bloqueosTurno.map(b => b.manicurista);
      const motivoBloqueo = (bloqueosTurno[0] && bloqueosTurno[0].motivo) || "Bloqueado";

      const libres = activas.filter(nombreM => {
        if (bloqueaTodas) return false;
        if (manicBloqueadas.includes(nombreM)) return false;
        if (ocupadas.includes(nombreM)) return false;
        return true;
      });

      let bloqueado = false;
      let textoEstado = "";

      if (manicElegida && manicElegida !== "CUALQUIERA") {
        const estaLibre = libres.includes(manicElegida);
        bloqueado = !estaLibre;
        textoEstado = estaLibre
          ? `Con ${manicElegida}`
          : (bloqueaTodas || manicBloqueadas.includes(manicElegida) ? motivoBloqueo : "Ocupado");
      } else {
        bloqueado = libres.length === 0;
        textoEstado = libres.length > 0
          ? `${libres.length} libre${libres.length > 1 ? "s" : ""}`
          : (bloqueaTodas ? motivoBloqueo : "Agotado");
      }

      resultado.push({
        jornada: franja.nombre,
        icono: franja.icono,
        rango: rango,
        bloqueado: bloqueado,
        textoEstado: textoEstado,
        libres: libres
      });
    }
  });

  return resultado;
}

function cargarTurnos() {
  const fecha = document.getElementById("inputFecha").value;
  const manic = document.getElementById("selectedManicurista").value;
  const cont = document.getElementById("turnosContainer");
  document.getElementById("selectedTurno").value = "";
  actualizarProgreso();

  if (!fecha) return;

  const turnos = calcularTurnosDisponibles(fecha, manic);
  cont.innerHTML = "";

  let libresCount = 0;
  const grupos = {};

  turnos.forEach(t => {
    if (!t.bloqueado) libresCount++;
    if (!grupos[t.jornada]) grupos[t.jornada] = { icono: t.icono, items: [] };
    grupos[t.jornada].items.push(t);
  });

  document.getElementById("lblDisponibilidadResumen").textContent = `${libresCount} disponibles`;

  Object.keys(grupos).forEach(jNombre => {
    const header = document.createElement("div");
    header.className = "jornada-header";
    header.textContent = `${grupos[jNombre].icono} ${jNombre}`;
    cont.appendChild(header);

    const grid = document.createElement("div");
    grid.className = "turnos-grid";

    grupos[jNombre].items.forEach(t => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "slot-btn" + (t.bloqueado ? " locked" : "");
      btn.disabled = t.bloqueado;
      btn.innerHTML = `
        <div>
          <span class="slot-time">${t.rango}</span>
          <span class="slot-sub">${t.bloqueado ? "No disponible" : t.textoEstado}</span>
        </div>
        <span class="slot-pill">${t.bloqueado ? "🔒 " + t.textoEstado : "Libre"}</span>
      `;
      if (!t.bloqueado) {
        btn.onclick = function() {
          document.querySelectorAll(".slot-btn").forEach(b => b.classList.remove("selected"));
          btn.classList.add("selected");
          document.getElementById("selectedTurno").value = t.rango;
          actualizarProgreso();
        };
      }
      grid.appendChild(btn);
    });

    cont.appendChild(grid);
  });
}

document.getElementById("salonBookingForm").addEventListener("submit", async function(e) {
  e.preventDefault();
  const idxSrv = document.getElementById("selectServicio").value;
  const turnoSel = document.getElementById("selectedTurno").value;
  const fecha = document.getElementById("inputFecha").value;
  const manicElegida = document.getElementById("selectedManicurista").value;

  if (idxSrv === "") { alert("Por favor elige un servicio."); return; }
  if (!turnoSel) { alert("Por favor selecciona un turno disponible."); return; }

  const srv = estadoApp.servicios[idxSrv];
  const turnos = calcularTurnosDisponibles(fecha, manicElegida);
  const objTurno = turnos.find(t => t.rango === turnoSel);

  if (!objTurno || objTurno.bloqueado || objTurno.libres.length === 0) {
    alert("Ese turno ya no está disponible.");
    cargarTurnos();
    return;
  }

  const manicLocal = manicElegida !== "CUALQUIERA" ? manicElegida : objTurno.libres[0];
  const nombre = document.getElementById("inputNombre").value.trim();
  const whatsapp = document.getElementById("inputWhatsapp").value.trim();
  const nota = document.getElementById("inputNota").value.trim();

  const btnSubmit = document.getElementById("btnSubmitReserva");
  btnSubmit.disabled = true;
  btnSubmit.textContent = "Guardando cita...";

  try {
    let citaFinal = {
      idCita: "CIT-" + Math.floor(1000 + Math.random() * 9000),
      fecha: fecha,
      turno: turnoSel,
      manicurista: manicLocal,
      clienta: nombre,
      whatsapp: formatearWhatsappCol(whatsapp),
      servicio: srv.nombre,
      precio: srv.precio,
      estado: "Confirmada",
      nota: nota
    };
    let visitasTotales = registrarVisitaLocal(nombre, whatsapp, fecha, manicLocal, nota, true).visitas;

    if (tieneBackendConfigurado()) {
      const res = await apiPost({
        action: "crearCita",
        fecha: fecha,
        turno: turnoSel,
        manicurista: manicElegida,
        clienta: nombre,
        whatsapp: whatsapp,
        servicio: srv.nombre,
        precio: srv.precio,
        nota: nota
      });

      if (!res.ok) {
        alert(res.error || "No se pudo guardar la cita.");
        cargarTurnos();
        return;
      }

      citaFinal = res.cita;
      visitasTotales = res.visitas || visitasTotales;
    }

    estadoApp.citas.push({
      idCita: citaFinal.idCita,
      fecha: citaFinal.fecha,
      turno: citaFinal.turno,
      manicurista: citaFinal.manicurista,
      estado: citaFinal.estado || "Confirmada"
    });

    document.getElementById("stepsIndicator").classList.add("hidden");
    document.getElementById("bookingFormWrapper").classList.add("hidden");
    document.getElementById("bookingSuccessWrapper").classList.remove("hidden");

    document.getElementById("ticketDetails").innerHTML = `
      <div><span>Código:</span><strong>${citaFinal.idCita}</strong></div>
      <div><span>Clienta:</span><strong>${nombre} (Visita #${visitasTotales})</strong></div>
      <div><span>Especialista:</span><strong>${citaFinal.manicurista}</strong></div>
      <div><span>Servicio:</span><strong>${citaFinal.servicio}</strong></div>
      <div><span>Fecha y hora:</span><strong>${citaFinal.fecha} · ${citaFinal.turno}</strong></div>
      <div><span>Valor:</span><strong>$${Number(citaFinal.precio || srv.precio).toLocaleString("es-CO")}</strong></div>
    `;
  } catch (err) {
    alert("Error al confirmar la cita: " + err.message);
  } finally {
    btnSubmit.disabled = false;
    btnSubmit.textContent = "Confirmar Mi Cita";
  }
});

function resetBooking() {
  document.getElementById("salonBookingForm").reset();
  document.getElementById("inputFecha").value = obtenerHoyISO();
  document.getElementById("bookingSuccessWrapper").classList.add("hidden");
  document.getElementById("stepsIndicator").classList.remove("hidden");
  document.getElementById("bookingFormWrapper").classList.remove("hidden");
  cargarTurnos();
}

/* PANEL INTERNO (RESUMEN SENCILLO DEL DÍA) */
function buscarUsuarioLocalPorPin(pin) {
  return SALON_CONFIG.equipo.find(u => u.activo && String(u.pin) === String(pin).trim());
}

async function loginInterno() {
  const pin = document.getElementById("inputPin").value.trim();
  if (!pin) {
    alert("Ingresa tu PIN.");
    return;
  }

  if (tieneBackendConfigurado()) {
    try {
      const res = await apiGet({ action: "panelInterno", pin: pin });
      if (!res.ok) {
        alert(res.error || "PIN incorrecto.");
        return;
      }
      estadoApp.pinActivo = pin;
      estadoApp.usuarioInterno = res.usuario;
      estadoApp.citas = res.citas || [];
      estadoApp.bloqueos = res.bloqueos || [];
      estadoApp.clientas = res.clientas || [];
      renderPanelInterno();
      return;
    } catch (err) {
      alert("Error al validar PIN en el servidor: " + err.message);
      return;
    }
  }

  const user = buscarUsuarioLocalPorPin(pin);
  if (!user) {
    alert("PIN incorrecto.");
    return;
  }
  estadoApp.pinActivo = pin;
  estadoApp.usuarioInterno = { id: user.id, nombre: user.nombre, rol: user.rol };
  renderPanelInterno();
}

async function cargarDatosAdmin() {
  if (!estadoApp.pinActivo) return;

  if (tieneBackendConfigurado()) {
    try {
      const res = await apiGet({ action: "panelInterno", pin: estadoApp.pinActivo });
      if (res && res.ok) {
        estadoApp.usuarioInterno = res.usuario;
        estadoApp.citas = res.citas || [];
        estadoApp.bloqueos = res.bloqueos || [];
        estadoApp.clientas = res.clientas || [];
      }
    } catch (err) {
      console.warn("Error refrescando panel interno:", err.message);
    }
  }

  renderPanelInterno();
}

function renderPanelInterno() {
  const user = estadoApp.usuarioInterno;
  if (!user) return;

  document.getElementById("loginPinWrapper").classList.add("hidden");
  document.getElementById("dashboardWrapper").classList.remove("hidden");

  document.getElementById("lblUserName").textContent = "Hola, " + user.nombre;
  document.getElementById("lblUserRole").textContent = user.rol;

  const isAdmin = user.rol === "Admin";
  const fechaFiltro = document.getElementById("inputFechaAdmin").value;

  document.getElementById("manicuristaDiaBlock").classList.toggle("hidden", isAdmin);
  document.getElementById("adminOnlyBlock").classList.toggle("hidden", !isAdmin);
  document.getElementById("fidelidadAdminWrapper").classList.toggle("hidden", !isAdmin);

  document.getElementById("lblTituloAgenda").textContent = isAdmin
    ? `Agenda del Día (${fechaFiltro})`
    : `Mi Agenda (${fechaFiltro})`;

  if (!isAdmin) {
    const completadasHoy = estadoApp.citas.filter(c =>
      c.fecha === fechaFiltro &&
      c.manicurista === user.nombre &&
      c.estado === "Completada"
    );
    const totalDiaManic = completadasHoy.reduce((acc, c) => acc + Number(c.precio || 0), 0);

    document.getElementById("lblFechaResumenManic").textContent = fechaFiltro;
    document.getElementById("kpiManicCantHoy").textContent = completadasHoy.length;
    document.getElementById("kpiManicTotalHoy").textContent = "$" + totalDiaManic.toLocaleString("es-CO");

    const listaComp = document.getElementById("listaCompletadosManicHoy");
    if (!completadasHoy.length) {
      listaComp.innerHTML = '<p class="helper-txt">Aún no tienes servicios marcados como Completada en esta fecha.</p>';
    } else {
      listaComp.innerHTML = completadasHoy.map(c => `
        <div class="cita-card" style="padding:9px 12px; margin-bottom:6px;">
          <strong>${c.turno}</strong> · ${c.servicio} — <strong>$${Number(c.precio || 0).toLocaleString("es-CO")}</strong>
          <span class="helper-txt"> (${c.clienta})</span>
        </div>
      `).join("");
    }
  } else {
    const citasHoyTodas = estadoApp.citas.filter(c => c.fecha === fechaFiltro);
    const completadasHoyTodas = citasHoyTodas.filter(c => c.estado === "Completada");
    const recurrentes = estadoApp.clientas.filter(cl => cl.visitas >= 2).length;

    document.getElementById("kpiCitasHoy").textContent = citasHoyTodas.length;
    document.getElementById("kpiCompletadasHoy").textContent = completadasHoyTodas.length;
    document.getElementById("kpiClientas").textContent = estadoApp.clientas.length;
    document.getElementById("kpiRecurrentes").textContent = recurrentes;

    const selBloq = document.getElementById("selectBloqManic");
    selBloq.innerHTML = '<option value="TODAS">Todo el equipo</option>';
    estadoApp.equipo
      .filter(u => u.rol === "Manicurista" && u.activo)
      .forEach(m => {
        const opt = document.createElement("option");
        opt.value = m.nombre;
        opt.textContent = m.nombre;
        selBloq.appendChild(opt);
      });

    const tbody = document.getElementById("tbodyFidelidad");
    tbody.innerHTML = "";
    [...estadoApp.clientas]
      .sort((a, b) => b.visitas - a.visitas)
      .forEach(cl => {
        const tr = document.createElement("tr");
        tr.innerHTML = `
          <td><strong>${cl.nombre}</strong></td>
          <td>${cl.whatsapp}</td>
          <td><strong>${cl.visitas}</strong></td>
          <td>${cl.ultimaVisita}</td>
          <td>${cl.habitual}</td>
          <td>${cl.nota || "-"}</td>
        `;
        tbody.appendChild(tr);
      });
  }

  const citasDia = estadoApp.citas.filter(c => {
    if (c.fecha !== fechaFiltro) return false;
    return isAdmin ? true : c.manicurista === user.nombre;
  });

  renderCitasAdmin(citasDia, isAdmin);
}

function renderCitasAdmin(citas, isAdmin) {
  const cont = document.getElementById("listaCitasAdmin");
  cont.innerHTML = "";

  if (!citas.length) {
    cont.innerHTML = '<p class="helper-txt">No hay citas para esta fecha.</p>';
    return;
  }

  citas.forEach(c => {
    const cls = "st-" + String(c.estado || "Confirmada").replace(/\s+/g, "");
    const div = document.createElement("div");
    div.className = "cita-card";
    div.innerHTML = `
      <div class="cita-header-row">
        <div>
          <strong>⏰ ${c.turno}</strong> · <span style="color:var(--rose-deep); font-weight:700;">${c.clienta}</span> (${c.whatsapp})<br>
          <span class="helper-txt">💅 ${c.servicio} ($${Number(c.precio || 0).toLocaleString("es-CO")}) ${isAdmin ? "· Especialista: <b>" + c.manicurista + "</b>" : ""}</span>
          ${c.nota ? '<br><span class="helper-txt">📝 ' + c.nota + "</span>" : ""}
        </div>
        <div style="display:flex; align-items:center; gap:8px;">
          <span class="status-badge ${cls}">${c.estado}</span>
          <select onchange="cambiarEstado('${c.idCita}', this.value)" style="padding:6px 10px; font-size:0.8rem; border-radius:10px; width:auto;">
            <option value="">Estado...</option>
            <option value="Confirmada">Confirmada</option>
            <option value="Completada">Completada</option>
            <option value="Cancelada">Cancelada</option>
            <option value="No Asistió">No Asistió</option>
          </select>
        </div>
      </div>
      <div class="cita-wa-actions">
        <button type="button" class="btn-mini-book" onclick="abrirWhatsappCita('${c.idCita}', 'confirmar')">
          ✅ Confirmar WA
        </button>
        <button type="button" class="btn-mini-book" onclick="abrirWhatsappCita('${c.idCita}', 'recordar')">
          🔔 Recordar WA
        </button>
        <button type="button" class="btn-mini-book" onclick="abrirWhatsappCita('${c.idCita}', 'cancelar')">
          ❌ Cancelar WA
        </button>
      </div>
    `;
    cont.appendChild(div);
  });
}

async function cambiarEstado(idCita, nuevoEstado) {
  if (!nuevoEstado) return;
  const cita = estadoApp.citas.find(c => c.idCita === idCita);
  if (!cita) return;

  if (tieneBackendConfigurado()) {
    try {
      const res = await apiPost({
        action: "cambiarEstadoCita",
        pin: estadoApp.pinActivo,
        idCita: idCita,
        estado: nuevoEstado
      });
      if (!res.ok) {
        alert(res.error || "No se pudo actualizar el estado.");
        return;
      }
      await cargarDatosAdmin();
      return;
    } catch (err) {
      alert("Error al actualizar estado: " + err.message);
      return;
    }
  }

  cita.estado = nuevoEstado;
  renderPanelInterno();
}

async function aplicarBloqueoAdmin() {
  const fecha = document.getElementById("inputFechaAdmin").value;
  const turno = document.getElementById("selectBloqTurno").value;
  const manic = document.getElementById("selectBloqManic").value;
  const motivo = document.getElementById("inputBloqMotivo").value.trim() || "Bloqueado";

  if (tieneBackendConfigurado()) {
    try {
      const res = await apiPost({
        action: "crearBloqueo",
        pin: estadoApp.pinActivo,
        fecha: fecha,
        turno: turno,
        manicurista: manic,
        motivo: motivo
      });
      if (!res.ok) {
        alert(res.error || "No se pudo guardar el bloqueo.");
        return;
      }
      document.getElementById("inputBloqMotivo").value = "";
      alert("Bloqueo guardado en Google Sheets.");
      await cargarDatosAdmin();
      return;
    } catch (err) {
      alert("Error al guardar bloqueo: " + err.message);
      return;
    }
  }

  estadoApp.bloqueos.push({
    fecha: fecha,
    turno: turno,
    manicurista: manic,
    motivo: motivo
  });

  document.getElementById("inputBloqMotivo").value = "";
  alert("Bloqueo aplicado en la sesión actual.");
  renderPanelInterno();
}

function logoutInterno() {
  estadoApp.pinActivo = "";
  estadoApp.usuarioInterno = null;
  document.getElementById("inputPin").value = "";
  document.getElementById("dashboardWrapper").classList.add("hidden");
  document.getElementById("loginPinWrapper").classList.remove("hidden");
}