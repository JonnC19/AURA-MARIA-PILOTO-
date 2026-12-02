/**
 * ============================================================================
 * CONFIG.JS — EDICIÓN RÁPIDA POR EMPRESA
 * Cambia aquí lo que varía de un salón a otro. No necesitas tocar app.js.
 * ============================================================================
 */

const EDITAR_RAPIDO = {
  monograma: "AM",
  nombreNegocio: "AURA MARIA",
  subtitulo: "Lounge & Spa",
  bienvenidaTitulo: "TE DAMOS LA BIENVENIDA",
  bienvenidaFrase: "Tu momento de cuidado y belleza",
  moneda: "COP",

  // Ruta de la imagen de fondo para la pantalla de bienvenida
  imagenFondoBienvenida: "assets/portada-inicio.jpg",

  // Texto del 3er botón combinado
  botonTresTitulo: "SERVICIOS, VIP & UBICACIÓN",
  botonTresSubtitulo: "Precios, promociones y cómo llegar",

  // Ubicación y contacto directo
  ubicacion: {
    direccion: "Calle 20 # 18 - 45, Local 2 · Centro",
    ciudad: "Arauca, Colombia",
    horarioTexto: "Lunes a Sábado · 8:00 AM - 12:00 PM y 2:00 PM - 6:00 PM",
    whatsappSalon: "573104567890",
    mensajeWhatsapp: "Hola, quisiera recibir información sobre sus servicios y citas.",
    linkMaps: "https://maps.google.com"
  },

  // Promociones y reglas de fidelidad VIP
  fidelidad: {
    visitasParaPremio: 5,
    premioTexto: "Diseño o decorado especial de cortesía en tu 5.ª visita",
    beneficioCumple: "Atención especial en tu mes de cumpleaños presentando tu registro"
  },

  promociones: [
    {
      badge: "Combo del Mes",
      titulo: "Manicure Semipermanente + Pedicure Spa",
      detalle: "Ideal para renovar manos y pies en una sola sesión con cuidado completo.",
      etiquetaPrecio: "Paquete Especial"
    },
    {
      badge: "Clientas Frecuentes",
      titulo: "Retoque Programado",
      detalle: "Agenda tu retoque a tiempo para mantener el brillo y la estructura intactos.",
      etiquetaPrecio: "Prioridad en Agenda"
    }
  ],

  // Conexión futura / piloto (pendiente de decisión obligatoria sobre almacenamiento en la nube)
  backend: {
    salonId: "aura-maria-01",
    apiUrl: "https://script.google.com/macros/s/AKfycbwrPCzoCIpHuKJGLo9dWRnZMk0cGg4aXXxkb3OBMRR0aOkKd_WdabIuhH7mSo2NNui7sQ/exec"
  }
};

const SALON_CONFIG = {
  ...EDITAR_RAPIDO,

  duracionTurnoMin: 90,
  franjas: [
    { nombre: "Mañana (8:00 AM - 12:00 PM)", icono: "☀️", inicioMin: 8 * 60, finMin: 12 * 60 },
    { nombre: "Tarde (2:00 PM - 6:00 PM)", icono: "🌙", inicioMin: 14 * 60, finMin: 18 * 60 }
  ],

  // Equipo de prueba (Admin PIN: 1234 | Manicuristas: 1111, 2222, 3333, 4444)
  equipo: [
    { id: "USR-00", nombre: "Administración", rol: "Admin", pin: "1234", especialidad: "Gestión del Salón", activo: true },
    { id: "USR-01", nombre: "Camila", rol: "Manicurista", pin: "1111", especialidad: "Acrílicas y Esculpidas", activo: true },
    { id: "USR-02", nombre: "Valeria", rol: "Manicurista", pin: "2222", especialidad: "Nail Art y Mano Alzada", activo: true },
    { id: "USR-03", nombre: "Sofía", rol: "Manicurista", pin: "3333", especialidad: "Semipermanente y Capping", activo: true },
    { id: "USR-04", nombre: "Daniela", rol: "Manicurista", pin: "4444", especialidad: "Soft Gel y Pedicure Spa", activo: true }
  ],

  servicios: [
    { codigo: "SRV-01", nombre: "Esmaltado Semipermanente", descripcion: "Preparación delicada de cutícula y esmaltado de larga duración.", precio: 35000, activo: true },
    { codigo: "SRV-02", nombre: "Uñas Acrílicas Esculpidas", descripcion: "Estructura estilizada en molde con acabado elegante y brillante.", precio: 75000, activo: true },
    { codigo: "SRV-03", nombre: "Retoque Acrílicas", descripcion: "Mantenimiento de crecimiento, balance y renovación de color.", precio: 50000, activo: true },
    { codigo: "SRV-04", nombre: "Soft Gel / Press-On", descripcion: "Ligereza y naturalidad con excelente fijación y estética limpia.", precio: 60000, activo: true },
    { codigo: "SRV-05", nombre: "Capping / Baño de Acrílico", descripcion: "Capa protectora sobre tu uña natural para mayor resistencia.", precio: 45000, activo: true },
    { codigo: "SRV-06", nombre: "Pedicure Spa + Semipermanente", descripcion: "Exfoliación suave, hidratación profunda y esmaltado duradero.", precio: 55000, activo: true }
  ],

  citasIniciales: [
    {
      idCita: "CIT-PRUEBA-01",
      fecha: "",
      turno: "08:00 - 09:30",
      manicurista: "Camila",
      clienta: "Valentina Gómez",
      whatsapp: "310 456 7890",
      servicio: "Uñas Acrílicas Esculpidas",
      precio: 75000,
      estado: "Confirmada",
      nota: "Tonos nude"
    }
  ],

  bloqueosIniciales: []
};