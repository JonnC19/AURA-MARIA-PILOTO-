/**
 * APP.JS - Lógica central desacoplada para Piloto (Apps Script / Local) y SaaS (Supabase)
 */

const PLACEHOLDER_IMG =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300">
      <rect width="400" height="300" fill="#fdf2f6"/>
      <text x="50%" y="48%" dominant-baseline="middle" text-anchor="middle" fill="#c96b8b" font-family="sans-serif" font-size="18" font-weight="bold">Aura María Estudio</text>
      <text x="50%" y="58%" dominant-baseline="middle" text-anchor="middle" fill="#8b6f7a" font-family="sans-serif" font-size="13">Foto de muestra</text>
    </svg>`
  );

const estadoApp = {
  servicios: [],
  manicuristas: [],
  citas: [],
  resenas: [],
  categoriaActiva: "Todas",
  reserva: {
    servicioId: null,
    manicuristaId: null,
    fecha: null,
    hora: null
  },
  calendario: {
    anio: new Date().getFullYear(),
    mes: new Date().getMonth()
  },
  estrellasSeleccionadas: 5,
  sesionInterna: null
};

// =========================================================================
// OBSERVABILIDAD Y TRANSPORTE SEGURO
// =========================================================================
function mostrarAvisoSincronizacion(mensaje, tipo = "error") {
  const texto = String(mensaje || "No se pudo sincronizar con Google Sheets.");
  const banner = document.getElementById("sync-alert");

  if (banner) {
    banner.textContent = texto;
    banner.dataset.estado = tipo; // "ok" | "pendiente" | "error"
    banner.classList.remove("oculto");
  } else if (typeof alert === "function") {
    alert(texto);
  }
  console.warn(`[Sync/${tipo}]`, texto);
}

async function postAppsScriptSeguro(action, payload, mensajeFallo) {
  if (!SALON_CONFIG.apps_script_url) {
    return { ok: true, localOnly: true };
  }

  const resp = await fetch(SALON_CONFIG.apps_script_url, {
    method: "POST",
    body: JSON.stringify({
      action,
      salon_id: SALON_CONFIG.salon_id,
      payload
    })
  });

  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status} en ${action}`);
  }

  const data = await resp.json();
  if (!data || data.ok === false) {
    throw new Error((data && (data.error || data.message)) || mensajeFallo);
  }
  return data;
}

// =========================================================================
// NORMALIZACIÓN CANÓNICA (EVITA DUPLICADOS Y DESFASES)
// =========================================================================
function normalizarTextoClave(valor) {
  return String(valor || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ");
}

function normalizarHoraHHMM(valor) {
  const s = String(valor || "").trim();
  const match = s.match(/(\d{1,2}):(\d{2})/);
  if (!match) return s;
  const hh = String(Number(match[1])).padStart(2, "0");
  const mm = match[2];
  return `${hh}:${mm}`;
}

function normalizarFechaISO(valor) {
  const s = String(valor || "").trim();
  const match = s.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : s;
}

function resolverManicuristaId(cita) {
  if (cita && cita.manicurista_id) return String(cita.manicurista_id).trim();
  const nombreClave = normalizarTextoClave(cita && cita.manicurista_nombre);
  if (!nombreClave) return "";
  const encontrada = (estadoApp.manicuristas || []).find(
    (m) => normalizarTextoClave(m.nombre) === nombreClave
  );
  return encontrada ? encontrada.manicurista_id : "";
}

function normalizarCita(cita) {
  const copia = Object.assign({}, cita || {});
  copia.salon_id = String(copia.salon_id || SALON_CONFIG.salon_id).trim();
  copia.fecha = normalizarFechaISO(copia.fecha);
  copia.hora_inicio = normalizarHoraHHMM(copia.hora_inicio || copia.turno || "");
  copia.estado = String(copia.estado || "confirmada").trim().toLowerCase();
  copia.cliente_whatsapp = normalizarTelefono(copia.cliente_whatsapp || copia.whatsapp || "");
  copia.manicurista_id = resolverManicuristaId(copia);
  copia.sync_estado = copia.sync_estado || "sincronizado";
  return copia;
}

function buildSlotKey(salonId, fecha, especialistaIdOrNombre, hora) {
  return [
    normalizarTextoClave(salonId || SALON_CONFIG.salon_id),
    normalizarFechaISO(fecha),
    normalizarTextoClave(especialistaIdOrNombre),
    normalizarHoraHHMM(hora)
  ].join("|");
}

// =========================================================================
// CAPA DE DATOS (ADAPTABLE A APPS SCRIPT HOY Y SUPABASE MAÑANA)
// =========================================================================
const DataService = {
  async cargarDatosIniciales(forzarRemoto = false) {
    estadoApp.servicios = SALON_CONFIG.servicios.filter((s) => s.activo);
    estadoApp.manicuristas = SALON_CONFIG.manicuristas.filter((m) => m.activo);

    const citasGuardadas = JSON.parse(localStorage.getItem("pilot_citas") || "[]").map(normalizarCita);
    const resenasGuardadas = JSON.parse(
      localStorage.getItem("pilot_resenas") || JSON.stringify(SALON_CONFIG.resenas_iniciales)
    );

    if (!forzarRemoto) {
      estadoApp.citas = citasGuardadas;
      estadoApp.resenas = resenasGuardadas;
    }

    if (SALON_CONFIG.apps_script_url) {
      try {
        const url = `${SALON_CONFIG.apps_script_url}?action=init&salon_id=${encodeURIComponent(SALON_CONFIG.salon_id)}&_t=${Date.now()}`;
        const resp = await fetch(url, { cache: "no-store" });
        const data = await resp.json();
        if (data && data.ok !== false) {
          if (Array.isArray(data.citas)) {
            const pendientes = citasGuardadas.filter((c) => c.sync_estado === "pendiente_sync");
            const remotas = data.citas.map(normalizarCita);
            const idsRemotos = new Set(remotas.map((c) => c.cita_id));
            estadoApp.citas = [
              ...remotas,
              ...pendientes.filter((p) => !idsRemotos.has(p.cita_id))
            ];
            localStorage.setItem("pilot_citas", JSON.stringify(estadoApp.citas));
          }
          if (Array.isArray(data.resenas)) {
            estadoApp.resenas = data.resenas;
            localStorage.setItem("pilot_resenas", JSON.stringify(estadoApp.resenas));
          }
        }
      } catch (err) {
        mostrarAvisoSincronizacion(
          "Mostrando respaldo local: no se pudo consultar Google Sheets.",
          "pendiente"
        );
      }
    }
  },

  async guardarCita(nuevaCita) {
    const citaNormalizada = normalizarCita(nuevaCita);

    if (SALON_CONFIG.apps_script_url) {
      const resp = await fetch(SALON_CONFIG.apps_script_url, {
        method: "POST",
        body: JSON.stringify({
          action: "crearCita",
          salon_id: SALON_CONFIG.salon_id,
          payload: citaNormalizada
        })
      });
      const data = await resp.json();

      if (!data || data.ok === false) {
        await DataService.cargarDatosIniciales(true);
        const err = new Error((data && data.error) || "Ese turno ya está ocupado.");
        err.code = (data && data.code) || "ERROR_REMOTO";
        throw err;
      }

      const confirmada = normalizarCita(Object.assign({}, data.cita || citaNormalizada, {
        sync_estado: "sincronizado"
      }));
      estadoApp.citas.push(confirmada);
      localStorage.setItem("pilot_citas", JSON.stringify(estadoApp.citas));
      mostrarAvisoSincronizacion("Cita confirmada y sincronizada con Sheets.", "ok");
      return confirmada;
    }

    estadoApp.citas.push(citaNormalizada);
    localStorage.setItem("pilot_citas", JSON.stringify(estadoApp.citas));
    return citaNormalizada;
  },

  // 1. CANCELAR CITA: no confirma cancelación si falla el servidor
  async cancelarCita(citaId, motivoCancelacion, clienteWhatsapp = "") {
    const canceladaEn = new Date().toISOString();
    const cita = estadoApp.citas.find((c) => c.cita_id === citaId);
    if (!cita) return false;

    const estadoPrevio = {
      estado: cita.estado,
      motivo_cancelacion: cita.motivo_cancelacion || "",
      cancelada_en: cita.cancelada_en || "",
      sync_estado: cita.sync_estado || "sincronizado"
    };

    const payload = {
      cita_id: citaId,
      cliente_whatsapp: normalizarTelefono(clienteWhatsapp || cita.cliente_whatsapp),
      estado: "cancelada",
      motivo_cancelacion: motivoCancelacion || "No especificado",
      cancelada_en: canceladaEn
    };

    try {
      await postAppsScriptSeguro(
        "cancelarCita",
        payload,
        "No se pudo confirmar la cancelación en Google Sheets."
      );

      cita.estado = "cancelada";
      cita.motivo_cancelacion = payload.motivo_cancelacion;
      cita.cancelada_en = canceladaEn;
      cita.sync_estado = "sincronizado";
      localStorage.setItem("pilot_citas", JSON.stringify(estadoApp.citas));
      mostrarAvisoSincronizacion("Cita cancelada y sincronizada.", "ok");
      return true;
    } catch (err) {
      Object.assign(cita, estadoPrevio, { sync_estado: "pendiente_sync" });
      localStorage.setItem("pilot_citas", JSON.stringify(estadoApp.citas));
      mostrarAvisoSincronizacion(
        `Pendiente de sincronizar: no se pudo cancelar la cita ${citaId}. Revisa tu conexión e intenta de nuevo.`,
        "pendiente"
      );
      return false;
    }
  },

  // 2. GUARDAR RESEÑA: no simula envío exitoso si falla el servidor
  async guardarResena(nuevaResena) {
    const payload = Object.assign({}, nuevaResena, {
      estado: nuevaResena.estado || "pendiente",
      fecha: nuevaResena.fecha || formatearFechaISO(new Date())
    });

    try {
      const data = await postAppsScriptSeguro(
        "crearResena",
        payload,
        "No se pudo registrar la reseña en Google Sheets."
      );
      const guardada = Object.assign({}, data.resena || payload, {
        sync_estado: "sincronizado"
      });
      estadoApp.resenas.push(guardada);
      localStorage.setItem("pilot_resenas", JSON.stringify(estadoApp.resenas));
      mostrarAvisoSincronizacion("Reseña enviada. Quedará visible al aprobarse.", "ok");
      return true;
    } catch (err) {
      mostrarAvisoSincronizacion(
        "Error de red: tu reseña no se pudo guardar en el servidor. No cierres la página y reintenta enviar.",
        "error"
      );
      return false;
    }
  }
};

// =========================================================================
// HELPERS DE FECHA, TELÉFONO Y REGLAS DE NEGOCIO
// =========================================================================
function formatearMoneda(valor) {
  return "$" + Number(valor || 0).toLocaleString("es-CO");
}

function normalizarTelefono(tel) {
  return String(tel || "").replace(/\D/g, "");
}

function parsearFechaHoraCita(fechaISO, horaStr) {
  const [y, m, d] = normalizarFechaISO(fechaISO).split("-").map(Number);
  const [hh, mm] = normalizarHoraHHMM(horaStr).split(":").map(Number);
  return new Date(y, (m || 1) - 1, d || 1, hh || 0, mm || 0, 0);
}

function puedeCancelarCita(cita) {
  if (!cita || cita.estado !== "confirmada") {
    return { permitida: false, motivo: "Solo se pueden cancelar citas confirmadas." };
  }
  const horasMin = Number(SALON_CONFIG.horas_minimas_cancelacion ?? 4);
  const fechaCita = parsearFechaHoraCita(cita.fecha, cita.hora_inicio);
  const horasRestantes = (fechaCita.getTime() - Date.now()) / (1000 * 60 * 60);

  if (horasRestantes < horasMin) {
    return {
      permitida: false,
      motivo: `Faltan menos de ${horasMin} horas para tu cita. Escríbenos por WhatsApp para coordinar.`
    };
  }
  return { permitida: true, motivo: "" };
}

function obtenerCalificacionManicurista(manicuristaId) {
  const aprobadas = estadoApp.resenas.filter(
    (r) => r.estado === "aprobada" && r.manicurista_id === manicuristaId
  );
  if (aprobadas.length === 0) {
    return { promedio: "5.0", total: 0 };
  }
  const suma = aprobadas.reduce((acc, r) => acc + Number(r.estrellas), 0);
  return {
    promedio: (suma / aprobadas.length).toFixed(1),
    total: aprobadas.length
  };
}

// =========================================================================
// INICIALIZACIÓN
// =========================================================================
document.addEventListener("DOMContentLoaded", async () => {
  await DataService.cargarDatosIniciales(false);
  aplicarTextosYEnlacesSalon();
  renderizarCatalogoServicios();
  renderizarEquipo();
  renderizarSelectoresPaso1();
  renderizarResenas();
});

function aplicarTextosYEnlacesSalon() {
  document.getElementById("salonNombreHeader").textContent = SALON_CONFIG.nombre;
  document.getElementById("salonSloganHeader").textContent = SALON_CONFIG.slogan;
  document.getElementById("footerSalonNombre").textContent = SALON_CONFIG.nombre;
  document.getElementById("heroTitulo").textContent = SALON_CONFIG.hero_titulo;
  document.getElementById("heroBienvenida").textContent = SALON_CONFIG.mensaje_bienvenida;
  document.getElementById("salonDireccionText").textContent = SALON_CONFIG.direccion;
  document.getElementById("salonReferenciaText").textContent = SALON_CONFIG.referencia_ubicacion;
  document.getElementById("textoPuntualidadFinal").textContent = SALON_CONFIG.mensaje_puntualidad;

  const logoEl = document.getElementById("salonLogoImg");
  if (logoEl && SALON_CONFIG.logo_url) {
    logoEl.src = SALON_CONFIG.logo_url;
    logoEl.onerror = () => {
      logoEl.style.display = "none";
    };
  }

  const msgWa = encodeURIComponent(`Hola ${SALON_CONFIG.nombre}, me gustaría recibir información sobre cómo llegar.`);
  const waUrl = `https://wa.me/${SALON_CONFIG.whatsapp}?text=${msgWa}`;

  document.getElementById("btnMapsInicio").href = SALON_CONFIG.maps_url;
  document.getElementById("btnWhatsappInicio").href = waUrl;
  document.getElementById("btnMapsConfirmacion").href = SALON_CONFIG.maps_url;
  document.getElementById("btnWhatsappConfirmacion").href = waUrl;
}

// =========================================================================
// NAVEGACIÓN ENTRE VISTAS
// =========================================================================
async function navegarA(vista) {
  const secciones = {
    bienvenida: "viewBienvenida",
    servicios: "viewServicios",
    equipo: "viewEquipo",
    agenda: "viewAgenda",
    consulta: "viewConsulta",
    resenas: "viewResenas",
    interno: "viewInterno"
  };

  Object.values(secciones).forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.classList.add("oculto");
  });

  const destino = document.getElementById(secciones[vista] || "viewBienvenida");
  if (destino) destino.classList.remove("oculto");

  document.querySelectorAll(".nav-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.vista === vista);
  });

  if (vista === "agenda" || vista === "consulta" || vista === "interno") {
    await DataService.cargarDatosIniciales(true);
    if (vista === "agenda" && estadoApp.reserva.fecha) {
      renderizarCalendarioMensual();
      renderizarHorariosPorJornada(estadoApp.reserva.fecha);
    }
    if (vista === "interno" && estadoApp.sesionInterna) {
      renderizarPanelInterno();
    }
  }

  window.scrollTo({ top: 0, behavior: "smooth" });
}

// =========================================================================
// SERVICIOS Y MODAL CON GALERÍA BAJO DEMANDA
// =========================================================================
function renderizarCatalogoServicios() {
  const categorias = ["Todas", ...new Set(estadoApp.servicios.map((s) => s.categoria))];
  const filtroContainer = document.getElementById("categoriasFiltro");

  filtroContainer.innerHTML = categorias
    .map(
      (cat) => `
      <button type="button" class="filter-chip ${estadoApp.categoriaActiva === cat ? "active" : ""}"
        onclick="filtrarServicios('${cat}')">${cat}</button>
    `
    )
    .join("");

  const filtrados =
    estadoApp.categoriaActiva === "Todas"
      ? estadoApp.servicios
      : estadoApp.servicios.filter((s) => s.categoria === estadoApp.categoriaActiva);

  const grid = document.getElementById("listaServiciosGrid");
  grid.innerHTML = filtrados
    .map(
      (s) => `
      <article class="item-card" onclick="abrirModalServicio('${s.servicio_id}')">
        <img src="${s.foto_principal}" onerror="this.src='${PLACEHOLDER_IMG}'" alt="${s.nombre}" class="item-card-img" />
        <div class="item-card-body">
          <div class="item-card-top">
            <h4>${s.nombre}</h4>
            <span class="price-badge">${formatearMoneda(s.precio)}</span>
          </div>
          <p class="item-card-desc">${s.descripcion}</p>
          <div class="item-card-footer">
            <span>⏱️ ${s.duracion_min} min</span>
            <span>Ver fotos (${(s.galeria_fotos || []).length}) →</span>
          </div>
        </div>
      </article>
    `
    )
    .join("");
}

function filtrarServicios(categoria) {
  estadoApp.categoriaActiva = categoria;
  renderizarCatalogoServicios();
}

function abrirModalServicio(servicioId) {
  const servicio = estadoApp.servicios.find((s) => s.servicio_id === servicioId);
  if (!servicio) return;

  document.getElementById("modalServCategoria").textContent = servicio.categoria;
  document.getElementById("modalServTitulo").textContent = servicio.nombre;
  document.getElementById("modalServDesc").textContent = servicio.descripcion;
  document.getElementById("modalServPrecio").textContent = `Valor: ${formatearMoneda(servicio.precio)}`;
  document.getElementById("modalServDuracion").textContent = `Duración: ${servicio.duracion_min} min`;

  const fotos = servicio.galeria_fotos && servicio.galeria_fotos.length > 0
    ? servicio.galeria_fotos
    : [servicio.foto_principal];

  document.getElementById("modalServGaleria").innerHTML = fotos
    .map(
      (url) => `<img src="${url}" onerror="this.src='${PLACEHOLDER_IMG}'" alt="${servicio.nombre}" loading="lazy" />`
    )
    .join("");

  document.getElementById("modalServBtnAgendar").onclick = () => {
    cerrarModal("modalServicio");
    seleccionarServicioAgenda(servicio.servicio_id);
    navegarA("agenda");
  };

  document.getElementById("modalServicio").classList.remove("oculto");
}

// =========================================================================
// EQUIPO DE MANICURISTAS Y MODAL CON PERFIL, CALIFICACIÓN Y TRABAJOS
// =========================================================================
function renderizarEquipo() {
  const grid = document.getElementById("listaEquipoGrid");
  grid.innerHTML = estadoApp.manicuristas
    .map((m) => {
      const rating = obtenerCalificacionManicurista(m.manicurista_id);
      return `
        <article class="item-card" onclick="abrirModalManicurista('${m.manicurista_id}', false)">
          <img src="${m.foto_perfil}" onerror="this.src='${PLACEHOLDER_IMG}'" alt="${m.nombre}" class="item-card-img" />
          <div class="item-card-body">
            <div class="item-card-top">
              <h4>${m.nombre}</h4>
              <span class="price-badge">★ ${rating.promedio}</span>
            </div>
            <p class="item-card-desc"><strong>${m.especialidad}</strong><br/>${m.bio_corta}</p>
            <div class="item-card-footer">
              <span>${rating.total} reseña(s)</span>
              <span>Ver trabajos (${(m.trabajos_fotos || []).length}) →</span>
            </div>
          </div>
        </article>
      `;
    })
    .join("");
}

function abrirModalManicurista(manicuristaId, desdeAgenda = false) {
  const mani = estadoApp.manicuristas.find((m) => m.manicurista_id === manicuristaId);
  if (!mani) return;

  const rating = obtenerCalificacionManicurista(mani.manicurista_id);
  const imgEl = document.getElementById("modalManiFoto");
  imgEl.src = mani.foto_perfil;
  imgEl.onerror = () => (imgEl.src = PLACEHOLDER_IMG);

  document.getElementById("modalManiNombre").textContent = mani.nombre;
  document.getElementById("modalManiEspecialidad").textContent = mani.especialidad;
  document.getElementById("modalManiRating").textContent = `★ ${rating.promedio} (${rating.total} reseñas)`;
  document.getElementById("modalManiBio").textContent = mani.bio_corta;

  const trabajos = mani.trabajos_fotos || [];
  document.getElementById("modalManiTrabajos").innerHTML =
    trabajos.length > 0
      ? trabajos
          .map((url) => `<img src="${url}" onerror="this.src='${PLACEHOLDER_IMG}'" alt="Trabajo de ${mani.nombre}" loading="lazy" />`)
          .join("")
      : `<p class="small-note">Pronto agregaremos más fotos de sus trabajos.</p>`;

  const btnElegir = document.getElementById("modalManiBtnElegir");
  btnElegir.textContent = `Agendar con ${mani.nombre.split(" ")[0]}`;
  btnElegir.onclick = () => {
    cerrarModal("modalManicurista");
    seleccionarManicuristaAgenda(mani.manicurista_id);
    if (!desdeAgenda) navegarA("agenda");
  };

  document.getElementById("modalManicurista").classList.remove("oculto");
}

function cerrarModal(id) {
  document.getElementById(id).classList.add("oculto");
}

function cerrarModalSiFondo(event, id) {
  if (event.target.id === id) cerrarModal(id);
}

// =========================================================================
// AGENDA SECUENCIAL EN 3 PASOS + CALENDARIO COMPLETO
// =========================================================================
function renderizarSelectoresPaso1() {
  const contServicios = document.getElementById("agendaServiciosSelector");
  contServicios.innerHTML = estadoApp.servicios
    .map(
      (s) => `
      <div class="select-option-card ${estadoApp.reserva.servicioId === s.servicio_id ? "selected" : ""}"
        onclick="seleccionarServicioAgenda('${s.servicio_id}')">
        <strong>${s.nombre}</strong>
        <div class="option-actions-row">
          <span>${formatearMoneda(s.precio)} · ${s.duracion_min} min</span>
          <button type="button" class="perfil-inline-btn" onclick="event.stopPropagation(); abrirModalServicio('${s.servicio_id}')">Ver fotos</button>
        </div>
      </div>
    `
    )
    .join("");

  const contEquipo = document.getElementById("agendaEquipoSelector");
  const opcionCualquiera = `
    <div class="select-option-card ${estadoApp.reserva.manicuristaId === "cualquiera" ? "selected" : ""}"
      onclick="seleccionarManicuristaAgenda('cualquiera')">
      <div class="select-option-header">
        <div class="mini-avatar" style="display:grid;place-items:center;font-weight:bold;">✨</div>
        <div>
          <strong>Cualquiera disponible</strong>
          <div class="small-note">Te asignamos la primera especialista libre</div>
        </div>
      </div>
    </div>
  `;

  const opcionesManis = estadoApp.manicuristas
    .map((m) => {
      const rating = obtenerCalificacionManicurista(m.manicurista_id);
      return `
        <div class="select-option-card ${estadoApp.reserva.manicuristaId === m.manicurista_id ? "selected" : ""}"
          onclick="seleccionarManicuristaAgenda('${m.manicurista_id}')">
          <div class="select-option-header">
            <img src="${m.foto_perfil}" onerror="this.src='${PLACEHOLDER_IMG}'" alt="${m.nombre}" class="mini-avatar" />
            <div>
              <strong>${m.nombre}</strong>
              <div class="small-note">★ ${rating.promedio} · ${m.especialidad}</div>
            </div>
          </div>
          <div class="option-actions-row">
            <span></span>
            <button type="button" class="perfil-inline-btn" onclick="event.stopPropagation(); abrirModalManicurista('${m.manicurista_id}', true)">
              Ver perfil y trabajos
            </button>
          </div>
        </div>
      `;
    })
    .join("");

  contEquipo.innerHTML = opcionCualquiera + opcionesManis;
}

function seleccionarServicioAgenda(servicioId) {
  estadoApp.reserva.servicioId = servicioId;
  estadoApp.reserva.fecha = null;
  estadoApp.reserva.hora = null;
  renderizarSelectoresPaso1();
  verificarAvancePaso1();
}

function seleccionarManicuristaAgenda(manicuristaId) {
  estadoApp.reserva.manicuristaId = manicuristaId;
  estadoApp.reserva.fecha = null;
  estadoApp.reserva.hora = null;
  renderizarSelectoresPaso1();
  verificarAvancePaso1();
}

function verificarAvancePaso1() {
  if (estadoApp.reserva.servicioId && estadoApp.reserva.manicuristaId) {
    irAPaso(2);
    renderizarCalendarioMensual();
  }
}

function irAPaso(numeroPaso) {
  document.getElementById("confirmacionExitosaBox").classList.add("oculto");
  document.getElementById("paso1Container").classList.toggle("oculto", numeroPaso !== 1);
  document.getElementById("paso2Container").classList.toggle("oculto", numeroPaso !== 2);
  document.getElementById("paso3Container").classList.toggle("oculto", numeroPaso !== 3);

  [1, 2, 3].forEach((n) => {
    const badge = document.getElementById(`stepBadge${n}`);
    badge.classList.remove("active", "done");
    if (n === numeroPaso) badge.classList.add("active");
    if (n < numeroPaso) badge.classList.add("done");
  });

  if (numeroPaso === 3) {
    ocultarErrorReserva();
    actualizarResumenPaso3();
  }
}

function mostrarErrorReserva(mensaje) {
  const el = document.getElementById("errorReservaTexto");
  if (!el) return;
  el.textContent = mensaje;
  el.classList.remove("oculto");
}

function ocultarErrorReserva() {
  const el = document.getElementById("errorReservaTexto");
  if (!el) return;
  el.textContent = "";
  el.classList.add("oculto");
}

function cambiarMesCalendario(delta) {
  let { anio, mes } = estadoApp.calendario;
  mes += delta;
  if (mes < 0) {
    mes = 11;
    anio -= 1;
  } else if (mes > 11) {
    mes = 0;
    anio += 1;
  }
  estadoApp.calendario = { anio, mes };
  renderizarCalendarioMensual();
}

function renderizarCalendarioMensual() {
  const { anio, mes } = estadoApp.calendario;
  const nombresMeses = [
    "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
    "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"
  ];
  document.getElementById("calMesTitulo").textContent = `${nombresMeses[mes]} ${anio}`;

  const primerDiaSemana = new Date(anio, mes, 1).getDay();
  const offsetLunes = primerDiaSemana === 0 ? 6 : primerDiaSemana - 1;
  const diasEnMes = new Date(anio, mes + 1, 0).getDate();

  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);
  const hoyISO = formatearFechaISO(hoy);

  let html = "";
  for (let i = 0; i < offsetLunes; i++) {
    html += `<div class="cal-day empty"></div>`;
  }

  for (let dia = 1; dia <= diasEnMes; dia++) {
    const fechaObj = new Date(anio, mes, dia);
    const fechaISO = formatearFechaISO(fechaObj);
    const esPasado = fechaObj < hoy;
    const esCerrado = SALON_CONFIG.dias_cerrados.includes(fechaObj.getDay());
    const turnosLibres = obtenerTurnosDisponiblesFecha(fechaISO).filter((t) => t.disponible);
    const habilitado = !esPasado && !esCerrado && turnosLibres.length > 0;

    const clases = [
      "cal-day",
      habilitado ? "available" : "disabled",
      fechaISO === hoyISO ? "today" : "",
      estadoApp.reserva.fecha === fechaISO ? "selected" : ""
    ].join(" ");

    html += `
      <button type="button" class="${clases}" ${habilitado ? `onclick="seleccionarFechaCalendario('${fechaISO}')"` : "disabled"}>
        ${dia}
      </button>
    `;
  }

  document.getElementById("calendarioGrid").innerHTML = html;
}

function formatearFechaISO(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, "0");
  const d = String(dateObj.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function seleccionarFechaCalendario(fechaISO) {
  estadoApp.reserva.fecha = fechaISO;
  estadoApp.reserva.hora = null;
  renderizarCalendarioMensual();
  renderizarHorariosPorJornada(fechaISO);
}

function esSlotOcupado(fechaISO, horaStr, manicuristaId) {
  const fechaClave = normalizarFechaISO(fechaISO);
  const horaClave = normalizarHoraHHMM(horaStr);
  const maniObj = estadoApp.manicuristas.find((m) => m.manicurista_id === manicuristaId);
  const targetKeys = new Set([
    buildSlotKey(SALON_CONFIG.salon_id, fechaClave, manicuristaId, horaClave),
    maniObj ? buildSlotKey(SALON_CONFIG.salon_id, fechaClave, maniObj.nombre, horaClave) : ""
  ]);

  return estadoApp.citas.some((raw) => {
    const c = normalizarCita(raw);
    if (c.estado === "cancelada") return false;
    if (c.fecha !== fechaClave || c.hora_inicio !== horaClave) return false;
    const keyId = buildSlotKey(c.salon_id, c.fecha, c.manicurista_id, c.hora_inicio);
    const keyNombre = buildSlotKey(c.salon_id, c.fecha, c.manicurista_nombre, c.hora_inicio);
    return targetKeys.has(keyId) || targetKeys.has(keyNombre);
  });
}

function obtenerTurnosDisponiblesFecha(fechaISO) {
  const todasHoras = [
    ...SALON_CONFIG.horarios_base.manana.map((h) => ({ hora: normalizarHoraHHMM(h), jornada: "manana" })),
    ...SALON_CONFIG.horarios_base.tarde.map((h) => ({ hora: normalizarHoraHHMM(h), jornada: "tarde" }))
  ];

  const ahora = new Date();
  const hoyISO = formatearFechaISO(ahora);
  const minutosActuales = ahora.getHours() * 60 + ahora.getMinutes();

  return todasHoras.map((item) => {
    const [hh, mm] = item.hora.split(":").map(Number);
    const yaPasoHoy = fechaISO === hoyISO && hh * 60 + mm <= minutosActuales + 15;

    let ocupado = false;
    if (estadoApp.reserva.manicuristaId === "cualquiera") {
      ocupado = estadoApp.manicuristas.every((m) => esSlotOcupado(fechaISO, item.hora, m.manicurista_id));
    } else {
      ocupado = esSlotOcupado(fechaISO, item.hora, estadoApp.reserva.manicuristaId);
    }

    return {
      ...item,
      disponible: !yaPasoHoy && !ocupado,
      motivo: yaPasoHoy ? "Pasado" : ocupado ? "Ocupado" : "Libre"
    };
  });
}

function renderizarHorariosPorJornada(fechaISO) {
  const wrapper = document.getElementById("horariosWrapper");
  wrapper.classList.remove("oculto");
  document.getElementById("tituloFechaSeleccionada").textContent = `Horarios para el ${fechaISO}`;

  const turnos = obtenerTurnosDisponiblesFecha(fechaISO);
  const manana = turnos.filter((t) => t.jornada === "manana");
  const tarde = turnos.filter((t) => t.jornada === "tarde");

  const pintarBotones = (lista) =>
    lista
      .map(
        (t) => `
        <button type="button" class="slot-btn ${estadoApp.reserva.hora === t.hora ? "selected" : ""}"
          ${t.disponible ? `onclick="seleccionarHoraAgenda('${t.hora}')"` : "disabled"}>
          ${t.hora}
          <small>${t.motivo}</small>
        </button>
      `
      )
      .join("");

  document.getElementById("gridHorariosManana").innerHTML = pintarBotones(manana);
  document.getElementById("gridHorariosTarde").innerHTML = pintarBotones(tarde);
}

function seleccionarHoraAgenda(hora) {
  estadoApp.reserva.hora = normalizarHoraHHMM(hora);
  renderizarHorariosPorJornada(estadoApp.reserva.fecha);
  irAPaso(3);
}

function actualizarResumenPaso3() {
  const servicio = estadoApp.servicios.find((s) => s.servicio_id === estadoApp.reserva.servicioId);
  const mani =
    estadoApp.reserva.manicuristaId === "cualquiera"
      ? { nombre: "Cualquiera disponible" }
      : estadoApp.manicuristas.find((m) => m.manicurista_id === estadoApp.reserva.manicuristaId);

  document.getElementById("resumenServicio").textContent = servicio ? servicio.nombre : "-";
  document.getElementById("resumenManicurista").textContent = mani ? mani.nombre : "-";
  document.getElementById("resumenFechaHora").textContent = `${estadoApp.reserva.fecha} a las ${estadoApp.reserva.hora}`;
  document.getElementById("resumenPrecio").textContent = servicio ? formatearMoneda(servicio.precio) : "-";
}

async function confirmarReserva(event) {
  event.preventDefault();
  ocultarErrorReserva();

  const btnSubmit = document.getElementById("btnSubmitCita");
  btnSubmit.disabled = true;

  try {
    await DataService.cargarDatosIniciales(true);

    const nombre = document.getElementById("inputClienteNombre").value.trim();
    const whatsapp = normalizarTelefono(document.getElementById("inputClienteWhatsapp").value);
    const nota = document.getElementById("inputClienteNota").value.trim();
    const fechaISO = normalizarFechaISO(estadoApp.reserva.fecha);
    const horaHHMM = normalizarHoraHHMM(estadoApp.reserva.hora);

    const servicio = estadoApp.servicios.find((s) => s.servicio_id === estadoApp.reserva.servicioId);
    if (!servicio || !fechaISO || !horaHHMM) {
      mostrarErrorReserva("Completa servicio, fecha y hora antes de confirmar.");
      return;
    }

    let manicuristaAsignadaId = estadoApp.reserva.manicuristaId;
    if (manicuristaAsignadaId === "cualquiera") {
      const libre = estadoApp.manicuristas.find(
        (m) => !esSlotOcupado(fechaISO, horaHHMM, m.manicurista_id)
      );
      if (!libre) {
        mostrarErrorReserva("Ese horario ya se ocupó con todas las especialistas. Elige otro turno.");
        renderizarCalendarioMensual();
        renderizarHorariosPorJornada(fechaISO);
        return;
      }
      manicuristaAsignadaId = libre.manicurista_id;
    } else if (esSlotOcupado(fechaISO, horaHHMM, manicuristaAsignadaId)) {
      mostrarErrorReserva("Ese turno ya fue reservado. Elige otra hora en el paso 2.");
      renderizarCalendarioMensual();
      renderizarHorariosPorJornada(fechaISO);
      return;
    }

    const maniObj = estadoApp.manicuristas.find((m) => m.manicurista_id === manicuristaAsignadaId);

    const nuevaCita = {
      cita_id: "CITA-" + Date.now(),
      salon_id: SALON_CONFIG.salon_id,
      cliente_nombre: nombre,
      cliente_whatsapp: whatsapp,
      servicio_id: servicio.servicio_id,
      servicio_nombre: servicio.nombre,
      manicurista_id: manicuristaAsignadaId,
      manicurista_nombre: maniObj ? maniObj.nombre : "Especialista",
      fecha: fechaISO,
      hora_inicio: horaHHMM,
      precio: servicio.precio,
      nota,
      estado: "confirmada",
      motivo_cancelacion: "",
      cancelada_en: "",
      creada_en: new Date().toISOString()
    };

    const guardada = await DataService.guardarCita(nuevaCita);

    document.getElementById("paso3Container").classList.add("oculto");
    document.getElementById("confirmacionExitosaBox").classList.remove("oculto");

    document.getElementById("confirmacionDetalleFinal").innerHTML = `
      <div class="summary-row"><span>Clienta:</span><strong>${guardada.cliente_nombre}</strong></div>
      <div class="summary-row"><span>Servicio:</span><strong>${guardada.servicio_nombre}</strong></div>
      <div class="summary-row"><span>Especialista:</span><strong>${guardada.manicurista_nombre}</strong></div>
      <div class="summary-row"><span>Fecha y Hora:</span><strong>${guardada.fecha} · ${guardada.hora_inicio}</strong></div>
    `;

    const msgWa = encodeURIComponent(
      `Hola ${SALON_CONFIG.nombre}, soy ${guardada.cliente_nombre}. Acabo de agendar ${guardada.servicio_nombre} el ${guardada.fecha} a las ${guardada.hora_inicio}.`
    );
    document.getElementById("btnWhatsappConfirmacion").href = `https://wa.me/${SALON_CONFIG.whatsapp}?text=${msgWa}`;
  } catch (err) {
    mostrarErrorReserva(err.message || "No se pudo confirmar la cita. Intenta de nuevo.");
    if (estadoApp.reserva.fecha) {
      renderizarCalendarioMensual();
      renderizarHorariosPorJornada(estadoApp.reserva.fecha);
    }
  } finally {
    btnSubmit.disabled = false;
  }
}

function reiniciarAgenda() {
  estadoApp.reserva = { servicioId: null, manicuristaId: null, fecha: null, hora: null };
  document.getElementById("formConfirmarCita").reset();
  ocultarErrorReserva();
  document.getElementById("horariosWrapper").classList.add("oculto");
  renderizarSelectoresPaso1();
  irAPaso(1);
}

// =========================================================================
// VISTA CONSULTA DE CITA + CANCELACIÓN AUTOSERVICIO (4H) + REAGENDAR
// =========================================================================
async function buscarCitasCliente(event) {
  event.preventDefault();
  await DataService.cargarDatosIniciales(true);

  const telLimpio = normalizarTelefono(document.getElementById("inputBuscarWhatsapp").value);
  const encontradas = estadoApp.citas
    .map(normalizarCita)
    .filter((c) => telLimpio && c.cliente_whatsapp.includes(telLimpio) && c.estado !== "cancelada");

  const cont = document.getElementById("resultadosConsulta");
  if (encontradas.length === 0) {
    cont.innerHTML = `<p class="small-note">No encontramos citas activas con ese número. ¡Puedes agendar una ahora mismo!</p>`;
    return;
  }

  cont.innerHTML = encontradas
    .map((c) => {
      const msgWa = encodeURIComponent(
        `Hola ${SALON_CONFIG.nombre}, te escribo por mi cita de ${c.servicio_nombre} el ${c.fecha} a las ${c.hora_inicio}.`
      );
      const regla = puedeCancelarCita(c);

      return `
        <div class="summary-box mt-12" id="card-cita-${c.cita_id}">
          <div class="summary-row"><span>Servicio:</span><strong>${c.servicio_nombre}</strong></div>
          <div class="summary-row"><span>Especialista:</span><strong>${c.manicurista_nombre}</strong></div>
          <div class="summary-row"><span>Fecha y Hora:</span><strong>${c.fecha} · ${c.hora_inicio}</strong></div>
          <div class="punctuality-alert mt-12">
            ⏰ ${SALON_CONFIG.mensaje_puntualidad}
          </div>
          <div class="location-actions mt-12">
            <a href="${SALON_CONFIG.maps_url}" target="_blank" rel="noopener noreferrer" class="btn btn-maps">🗺️ Cómo llegar</a>
            <a href="https://wa.me/${SALON_CONFIG.whatsapp}?text=${msgWa}" target="_blank" rel="noopener noreferrer" class="btn btn-whatsapp">💬 WhatsApp</a>
            ${
              regla.permitida
                ? `<button type="button" class="btn btn-secondary" onclick="mostrarConfirmacionCancelar('${c.cita_id}')">Cancelar cita</button>`
                : `<span class="small-note">${regla.motivo}</span>`
            }
          </div>
          <div id="box-cancelar-${c.cita_id}" class="punctuality-alert oculto mt-12">
            <strong>¿Confirmas cancelar esta cita?</strong>
            <label class="field-label mt-12" for="motivo-${c.cita_id}">Motivo (opcional)</label>
            <select id="motivo-${c.cita_id}">
              <option value="Cambio de planes">Cambio de planes</option>
              <option value="Tema de salud">Tema de salud</option>
              <option value="Horario">No me sirve el horario</option>
              <option value="Otro">Otro</option>
            </select>
            <div class="location-actions mt-12">
              <button type="button" class="btn btn-primary" onclick="ejecutarCancelacionCliente('${c.cita_id}', '${telLimpio}')">Sí, cancelar y liberar cupo</button>
              <button type="button" class="btn btn-secondary" onclick="ocultarConfirmacionCancelar('${c.cita_id}')">Mantener cita</button>
            </div>
          </div>
        </div>
      `;
    })
    .join("");
}

function mostrarConfirmacionCancelar(citaId) {
  const box = document.getElementById(`box-cancelar-${citaId}`);
  if (box) box.classList.remove("oculto");
}

function ocultarConfirmacionCancelar(citaId) {
  const box = document.getElementById(`box-cancelar-${citaId}`);
  if (box) box.classList.add("oculto");
}

async function ejecutarCancelacionCliente(citaId, telConsultado) {
  const cita = estadoApp.citas.find((c) => c.cita_id === citaId);
  if (!cita) return;

  if (!normalizarTelefono(cita.cliente_whatsapp).includes(normalizarTelefono(telConsultado))) {
    return;
  }

  const regla = puedeCancelarCita(cita);
  if (!regla.permitida) {
    alert(regla.motivo);
    return;
  }

  const motivoEl = document.getElementById(`motivo-${citaId}`);
  const motivo = motivoEl ? motivoEl.value : "No especificado";
  const ok = await DataService.cancelarCita(citaId, motivo, cita.cliente_whatsapp);
  if (!ok) return;

  const card = document.getElementById(`card-cita-${citaId}`);
  if (card) {
    const msgWa = encodeURIComponent(
      `Hola ${SALON_CONFIG.nombre}, cancelé mi cita del ${cita.fecha} a las ${cita.hora_inicio} (${motivo}).`
    );
    card.innerHTML = `
      <div class="punctuality-alert">
        <strong>✅ Tu cita fue cancelada y el espacio quedó libre.</strong>
        <p class="mt-12">Motivo registrado: ${motivo}.</p>
      </div>
      <div class="location-actions mt-12">
        <button type="button" class="btn btn-primary" onclick="reagendarDesdeCita('${cita.servicio_id}', '${cita.manicurista_id}')">
          Reagendar esta cita
        </button>
        <a href="https://wa.me/${SALON_CONFIG.whatsapp}?text=${msgWa}" target="_blank" rel="noopener noreferrer" class="btn btn-whatsapp">
          💬 Avisar por WhatsApp
        </a>
      </div>
    `;
  }

  if (estadoApp.reserva.fecha === cita.fecha) {
    renderizarCalendarioMensual();
    renderizarHorariosPorJornada(cita.fecha);
  }
  if (estadoApp.sesionInterna) {
    renderizarPanelInterno();
  }
}

function reagendarDesdeCita(servicioId, manicuristaId) {
  const servicioExiste = estadoApp.servicios.some((s) => s.servicio_id === servicioId);
  const maniExiste = estadoApp.manicuristas.some((m) => m.manicurista_id === manicuristaId);

  estadoApp.reserva = {
    servicioId: servicioExiste ? servicioId : null,
    manicuristaId: maniExiste ? manicuristaId : "cualquiera",
    fecha: null,
    hora: null
  };

  renderizarSelectoresPaso1();
  navegarA("agenda");

  if (estadoApp.reserva.servicioId && estadoApp.reserva.manicuristaId) {
    irAPaso(2);
    renderizarCalendarioMensual();
  } else {
    irAPaso(1);
  }
}

// =========================================================================
// RESEÑAS Y CALIFICACIONES CON MODERACIÓN PREVIA
// =========================================================================
function renderizarResenas() {
  const selectMani = document.getElementById("resenaManicurista");
  selectMani.innerHTML =
    `<option value="">General / Todo el equipo</option>` +
    estadoApp.manicuristas.map((m) => `<option value="${m.manicurista_id}">${m.nombre}</option>`).join("");

  const selectServ = document.getElementById("resenaServicio");
  selectServ.innerHTML =
    `<option value="">No especificar servicio</option>` +
    estadoApp.servicios.map((s) => `<option value="${s.servicio_id}">${s.nombre}</option>`).join("");

  const aprobadas = estadoApp.resenas.filter((r) => r.estado === "aprobada");
  const total = aprobadas.length;
  const promedio =
    total > 0
      ? (aprobadas.reduce((acc, r) => acc + Number(r.estrellas), 0) / total).toFixed(1)
      : "5.0";

  document.getElementById("promedioGeneralNumero").textContent = promedio;
  document.getElementById("totalResenasTexto").textContent = `Basado en ${total} opinión(es) aprobada(s)`;

  const lista = document.getElementById("listaResenasAprobadas");
  if (total === 0) {
    lista.innerHTML = `<p class="small-note">Aún no hay reseñas publicadas. ¡Sé la primera en compartir tu experiencia!</p>`;
    return;
  }

  lista.innerHTML = aprobadas
    .slice()
    .reverse()
    .map((r) => {
      const mani = estadoApp.manicuristas.find((m) => m.manicurista_id === r.manicurista_id);
      const estrellasTexto = "★".repeat(r.estrellas) + "☆".repeat(5 - r.estrellas);
      return `
        <article class="review-item">
          <div class="item-card-top">
            <strong>${r.autor}</strong>
            <span class="stars-display">${estrellasTexto}</span>
          </div>
          ${mani ? `<small class="small-note">Atendida por: ${mani.nombre}</small>` : ""}
          <p class="mt-12">${r.comentario}</p>
        </article>
      `;
    })
    .join("");
}

function seleccionarEstrellas(valor) {
  estadoApp.estrellasSeleccionadas = valor;
  document.querySelectorAll("#starSelector button").forEach((btn) => {
    btn.classList.toggle("active", Number(btn.dataset.star) <= valor);
  });
}

async function enviarNuevaResena(event) {
  event.preventDefault();
  const autor = document.getElementById("resenaAutor").value.trim();
  const manicuristaId = document.getElementById("resenaManicurista").value;
  const servicioId = document.getElementById("resenaServicio").value;
  const comentario = document.getElementById("resenaComentario").value.trim();

  const nuevaResena = {
    resena_id: "REV-" + Date.now(),
    salon_id: SALON_CONFIG.salon_id,
    manicurista_id: manicuristaId || null,
    servicio_id: servicioId || null,
    autor,
    estrellas: estadoApp.estrellasSeleccionadas,
    comentario,
    estado: "pendiente",
    fecha: formatearFechaISO(new Date())
  };

  const ok = await DataService.guardarResena(nuevaResena);
  if (!ok) return;

  document.getElementById("formResena").reset();
  seleccionarEstrellas(5);
  document.getElementById("mensajeResenaEnviada").classList.remove("oculto");
}

// =========================================================================
// PANEL INTERNO CON PIN (ADMINISTRADOR Y MANICURISTAS)
// =========================================================================
function abrirAccesoInterno() {
  navegarA("interno");
  if (estadoApp.sesionInterna) {
    mostrarPanelAutenticado();
  } else {
    document.getElementById("panelLoginPin").classList.remove("oculto");
    document.getElementById("panelContenidoInterno").classList.add("oculto");
    document.getElementById("inputPinAcceso").value = "";
    document.getElementById("errorPinTexto").classList.add("oculto");
  }
}

function validarPinInterno(event) {
  event.preventDefault();
  const pinIngresado = document.getElementById("inputPinAcceso").value.trim();
  const errorEl = document.getElementById("errorPinTexto");

  if (pinIngresado === String(SALON_CONFIG.pin_admin)) {
    estadoApp.sesionInterna = {
      rol: "admin",
      nombre: "Administración",
      manicuristaId: null
    };
    errorEl.classList.add("oculto");
    mostrarPanelAutenticado();
    return;
  }

  const maniEncontrada = estadoApp.manicuristas.find(
    (m) => m.pin && String(m.pin) === pinIngresado
  );

  if (maniEncontrada) {
    estadoApp.sesionInterna = {
      rol: "manicurista",
      nombre: maniEncontrada.nombre,
      manicuristaId: maniEncontrada.manicurista_id
    };
    errorEl.classList.add("oculto");
    mostrarPanelAutenticado();
    return;
  }

  errorEl.classList.remove("oculto");
}

function mostrarPanelAutenticado() {
  const sesion = estadoApp.sesionInterna;
  if (!sesion) return;

  document.getElementById("panelLoginPin").classList.add("oculto");
  document.getElementById("panelContenidoInterno").classList.remove("oculto");

  const esAdmin = sesion.rol === "admin";
  document.getElementById("badgeRolActivo").textContent = esAdmin ? "Administrador" : "Especialista";
  document.getElementById("tituloUsuarioInterno").textContent = sesion.nombre;
  document.getElementById("bloqueModeracionResenas").classList.toggle("oculto", !esAdmin);
  document.getElementById("cardStatResenasPendientes").classList.toggle("oculto", !esAdmin);

  renderizarPanelInterno();
}

function cerrarSesionInterna() {
  estadoApp.sesionInterna = null;
  document.getElementById("panelContenidoInterno").classList.add("oculto");
  document.getElementById("panelLoginPin").classList.remove("oculto");
  document.getElementById("inputPinAcceso").value = "";
}

function renderizarPanelInterno() {
  const sesion = estadoApp.sesionInterna;
  if (!sesion) return;

  const esAdmin = sesion.rol === "admin";
  const fechaFiltro = document.getElementById("filtroFechaInterno").value;
  const estadoFiltro = document.getElementById("filtroEstadoInterno").value;

  let citasVisibles = estadoApp.citas.map(normalizarCita);
  if (!esAdmin && sesion.manicuristaId) {
    citasVisibles = citasVisibles.filter((c) => c.manicurista_id === sesion.manicuristaId);
  }

  document.getElementById("statTotalCitas").textContent = `${citasVisibles.length} cita(s)`;
  const confirmadasCount = citasVisibles.filter((c) => c.estado === "confirmada").length;
  document.getElementById("statCitasConfirmadas").textContent = `${confirmadasCount} confirmada(s)`;

  if (fechaFiltro) {
    citasVisibles = citasVisibles.filter((c) => c.fecha === fechaFiltro);
  }
  if (estadoFiltro !== "todos") {
    citasVisibles = citasVisibles.filter((c) => c.estado === estadoFiltro);
  }

  const listaCitasEl = document.getElementById("listaCitasInternas");
  if (citasVisibles.length === 0) {
    listaCitasEl.innerHTML = `<p class="small-note">No hay citas que coincidan con el filtro seleccionado.</p>`;
  } else {
    listaCitasEl.innerHTML = citasVisibles
      .slice()
      .reverse()
      .map(
        (c) => `
        <div class="admin-row-card">
          <div>
            <strong>${c.fecha} · ${c.hora_inicio}</strong> — ${c.servicio_nombre}
            ${c.sync_estado === "pendiente_sync" ? `<span class="status-badge status-cancelada">Pendiente sync</span>` : ""}
            <div class="small-note">
              Clienta: <strong>${c.cliente_nombre}</strong> (${c.cliente_whatsapp}) · Especialista: ${c.manicurista_nombre}
            </div>
            ${c.nota ? `<div class="small-note">Nota: "${c.nota}"</div>` : ""}
            ${c.estado === "cancelada" && c.motivo_cancelacion ? `<div class="small-note">Cancelada: ${c.motivo_cancelacion}${c.cancelada_en ? ` (${c.cancelada_en.slice(0, 16).replace("T", " ")})` : ""}</div>` : ""}
          </div>
          <div class="action-mini-group">
            <span class="status-badge status-${c.estado}">${c.estado}</span>
            ${c.estado !== "completada" ? `<button type="button" class="btn-mini approve" onclick="cambiarEstadoCitaInterno('${c.cita_id}', 'completada')">Completar</button>` : ""}
            ${c.estado !== "cancelada" ? `<button type="button" class="btn-mini reject" onclick="cambiarEstadoCitaInterno('${c.cita_id}', 'cancelada')">Cancelar</button>` : ""}
          </div>
        </div>
      `
      )
      .join("");
  }

  if (esAdmin) {
    const pendientes = estadoApp.resenas.filter((r) => r.estado === "pendiente");
    document.getElementById("statResenasPendientes").textContent = `${pendientes.length} por revisar`;

    const listaResenasEl = document.getElementById("listaResenasInternas");
    if (estadoApp.resenas.length === 0) {
      listaResenasEl.innerHTML = `<p class="small-note">Aún no hay reseñas registradas.</p>`;
    } else {
      listaResenasEl.innerHTML = estadoApp.resenas
        .slice()
        .reverse()
        .map((r) => {
          const mani = estadoApp.manicuristas.find((m) => m.manicurista_id === r.manicurista_id);
          return `
            <div class="admin-row-card">
              <div>
                <strong>${r.autor}</strong> <span class="stars-display">${"★".repeat(r.estrellas)}</span>
                <span class="status-badge status-${r.estado}">${r.estado}</span>
                ${r.sync_estado === "pendiente_sync" ? `<span class="status-badge status-cancelada">Pendiente sync</span>` : ""}
                <div class="small-note">${r.fecha}${mani ? ` · Especialista: ${mani.nombre}` : ""}</div>
                <p class="mt-12">${r.comentario}</p>
              </div>
              <div class="action-mini-group">
                ${r.estado !== "aprobada" ? `<button type="button" class="btn-mini approve" onclick="cambiarEstadoResenaInterno('${r.resena_id}', 'aprobada')">Aprobar</button>` : ""}
                ${r.estado !== "rechazada" ? `<button type="button" class="btn-mini reject" onclick="cambiarEstadoResenaInterno('${r.resena_id}', 'rechazada')">Rechazar</button>` : ""}
              </div>
            </div>
          `;
        })
        .join("");
    }
  }
}

// 3. CAMBIAR ESTADO DE CITA INTERNO: rollback si falla el servidor
async function cambiarEstadoCitaInterno(citaId, nuevoEstado) {
  const cita = estadoApp.citas.find((c) => c.cita_id === citaId);
  if (!cita) return;

  const estadoAnterior = cita.estado;
  cita.estado = nuevoEstado;
  cita.sync_estado = "sincronizando";
  renderizarPanelInterno();

  try {
    await postAppsScriptSeguro(
      "actualizarEstadoCita",
      { cita_id: citaId, estado: nuevoEstado },
      "No se pudo actualizar el estado de la cita en Google Sheets."
    );
    cita.sync_estado = "sincronizado";
    localStorage.setItem("pilot_citas", JSON.stringify(estadoApp.citas));
    mostrarAvisoSincronizacion("Estado de cita sincronizado.", "ok");
  } catch (err) {
    cita.estado = estadoAnterior;
    cita.sync_estado = "pendiente_sync";
    localStorage.setItem("pilot_citas", JSON.stringify(estadoApp.citas));
    mostrarAvisoSincronizacion(
      `Pendiente de sincronizar (Cita ${citaId}): no se guardó "${nuevoEstado}". Reintenta en el panel.`,
      "pendiente"
    );
  }

  renderizarPanelInterno();
}

// 4. CAMBIAR ESTADO DE RESEÑA INTERNO: rollback si falla el servidor
async function cambiarEstadoResenaInterno(resenaId, nuevoEstado) {
  const resena = estadoApp.resenas.find((r) => r.resena_id === resenaId);
  if (!resena) return;

  const estadoAnterior = resena.estado;
  resena.estado = nuevoEstado;
  resena.sync_estado = "sincronizando";
  renderizarPanelInterno();

  try {
    await postAppsScriptSeguro(
      "actualizarEstadoResena",
      { resena_id: resenaId, estado: nuevoEstado },
      "No se pudo actualizar la reseña en Google Sheets."
    );
    resena.sync_estado = "sincronizado";
    localStorage.setItem("pilot_resenas", JSON.stringify(estadoApp.resenas));
    mostrarAvisoSincronizacion(`Reseña marcada como "${nuevoEstado}".`, "ok");
    renderizarResenas();
    renderizarEquipo();
    renderizarSelectoresPaso1();
  } catch (err) {
    resena.estado = estadoAnterior;
    resena.sync_estado = "pendiente_sync";
    localStorage.setItem("pilot_resenas", JSON.stringify(estadoApp.resenas));
    mostrarAvisoSincronizacion(
      `Pendiente de sincronizar (Reseña ${resenaId}): no se aplicó "${nuevoEstado}". Reintenta en moderación.`,
      "pendiente"
    );
  }

  renderizarPanelInterno();
}