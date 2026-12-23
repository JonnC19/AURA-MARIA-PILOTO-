/**
 * CONFIG.JS - Datos del salón piloto estructurados con salon_id
 * Listo para operar localmente/Apps Script hoy y migrar a Supabase mañana.
 */
const SALON_CONFIG = {
  salon_id: "aura-maria-01",
  asset_version: "20261223-1",
  nombre: "Aura María Estudio",
  slogan: "Tu espacio de calma, detalle y cariño",
  logo_url: "assets/logo.png",
  hero_titulo: "Consiente tus manos en un espacio creado para ti",
  mensaje_bienvenida:
    "Cada cita es un momento especial para cuidarte con paciencia, dedicación y detalles que te hagan sonreír.",
  mensaje_puntualidad:
    "Por favor llega 10 minutos antes de tu cita para atenderte con toda la calma que mereces y cuidar el tiempo de las siguientes clientas.",
  direccion: "Carrera 38C #16-75",
  referencia_ubicacion: "A media cuadra del parque central, frente a la panadería.",
  maps_url: "https://maps.google.com/?q=Arauca,+Colombia",
  whatsapp: "573025897311",

  // PIN de acceso interno para pruebas del piloto (se reemplazará por auth real en la nube)
  pin_admin: "1234",

  // URL de Apps Script (/exec)
  apps_script_url: "https://script.google.com/macros/s/AKfycbwSctgxXkB5W5qK8qWT5ssx37ek_bfK5QKoh9arBIsZ5LD7yFF8VnfHR0AWpVhjk_-xRg/exec",

  // Horas mínimas de anticipación para que la clienta cancele sola
  horas_minimas_cancelacion: 4,

  // Días cerrados por semana (0 = Domingo, 1 = Lunes ... 6 = Sábado)
  dias_cerrados: [0],

  // Horarios base del salón separados por jornada
  horarios_base: {
    manana: ["08:00", "09:30", "11:00"],
    tarde: ["14:00", "15:30", "17:00"]
  },

  // Catálogo de servicios con fotos bajo demanda
  servicios: [
    {
      servicio_id: "srv-semi",
      salon_id: "aura-maria-01",
      categoria: "Semipermanente",
      nombre: "Manicure Semipermanente",
      descripcion: "Limpieza profunda de cutícula, hidratación suave y esmaltado de alto brillo y duración.",
      precio: 45000,
      duracion_min: 60,
      foto_principal: "assets/servicios/semipermanente-1.jpg",
      galeria_fotos: [
        "assets/servicios/semipermanente-1.jpg",
        "assets/servicios/semipermanente-2.jpg",
        "assets/servicios/semipermanente-3.jpg"
      ],
      activo: true
    },
    {
      servicio_id: "srv-acrilicas",
      salon_id: "aura-maria-01",
      categoria: "Esculpidas",
      nombre: "Uñas Acrílicas Esculpidas",
      descripcion: "Extensión personalizada en largo y punta a tu gusto con acabado natural y resistente.",
      precio: 95000,
      duracion_min: 120,
      foto_principal: "assets/servicios/acrilicas-1.jpg",
      galeria_fotos: [
        "assets/servicios/acrilicas-1.jpg",
        "assets/servicios/acrilicas-2.jpg",
        "assets/servicios/acrilicas-3.jpg"
      ],
      activo: true
    },
    {
      servicio_id: "srv-softgel",
      salon_id: "aura-maria-01",
      categoria: "Soft Gel & Capping",
      nombre: "Sistema Soft Gel",
      descripcion: "Extensiones ligeras, flexibles y cómodas con acabado limpio y elegante.",
      precio: 80000,
      duracion_min: 90,
      foto_principal: "assets/servicios/softgel-1.jpg",
      galeria_fotos: [
        "assets/servicios/softgel-1.jpg",
        "assets/servicios/softgel-2.jpg"
      ],
      activo: true
    },
    {
      servicio_id: "srv-kapping",
      salon_id: "aura-maria-01",
      categoria: "Soft Gel & Capping",
      nombre: "Baño de Acrílico / Kapping",
      descripcion: "Capa protectora sobre tu uña natural para evitar quiebres y ayudarlas a crecer sanas.",
      precio: 65000,
      duracion_min: 75,
      foto_principal: "assets/servicios/kapping-1.jpg",
      galeria_fotos: [
        "assets/servicios/kapping-1.jpg",
        "assets/servicios/kapping-2.jpg"
      ],
      activo: true
    },
    {
      servicio_id: "srv-pedicure",
      salon_id: "aura-maria-01",
      categoria: "Pedicure Spa",
      nombre: "Pedicure Spa & Semipermanente",
      descripcion: "Exfoliación relajante, cuidado completo de uñas y esmaltado impecable.",
      precio: 55000,
      duracion_min: 75,
      foto_principal: "assets/servicios/pedicure-1.jpg",
      galeria_fotos: [
        "assets/servicios/pedicure-1.jpg",
        "assets/servicios/pedicure-2.jpg"
      ],
      activo: true
    },
    {
      servicio_id: "srv-retiro",
      salon_id: "aura-maria-01",
      categoria: "Adicionales",
      nombre: "Retiro Seguro + Hidratación",
      descripcion: "Retiro cuidadoso sin maltratar tu placa natural, con aceite nutritivo de cutícula.",
      precio: 20000,
      duracion_min: 30,
      foto_principal: "assets/servicios/retiro-1.jpg",
      galeria_fotos: [
        "assets/servicios/retiro-1.jpg"
      ],
      activo: true
    }
  ],

  // Equipo de manicuristas con bio, trabajos y PIN individual para pruebas
  manicuristas: [
    {
      manicurista_id: "mani-1",
      pin: "1111",
      salon_id: "aura-maria-01",
      nombre: "Valentina Gómez",
      especialidad: "Acrílicas y Diseño Mano Alzada",
      bio_corta: "Apasionada por los detalles delicados y las estructuras limpias. Te atiende con paciencia para lograr justo el diseño que sueñas.",
      foto_perfil: "assets/equipo/valentina-perfil.jpg",
      trabajos_fotos: [
        "assets/equipo/valentina-1.jpg",
        "assets/equipo/valentina-2.jpg",
        "assets/equipo/valentina-3.jpg"
      ],
      activo: true
    },
    {
      manicurista_id: "mani-2",
      pin: "2222",
      salon_id: "aura-maria-01",
      nombre: "Camila Torres",
      especialidad: "Semipermanente, Soft Gel y Kapping",
      bio_corta: "Especialista en cuidado de uña natural y acabados minimalistas elegantes. Su prioridad es que te sientas consentida.",
      foto_perfil: "assets/equipo/camila-perfil.jpg",
      trabajos_fotos: [
        "assets/equipo/camila-1.jpg",
        "assets/equipo/camila-2.jpg",
        "assets/equipo/camila-3.jpg"
      ],
      activo: true
    },
    {
      manicurista_id: "mani-3",
      pin: "3333",
      salon_id: "aura-maria-01",
      nombre: "Sofía Herrera",
      especialidad: "Pedicure Spa y Esmaltado Clásico",
      bio_corta: "Brinda una atención cálida y relajante de principio a fin, cuidando cada detalle de tus manos y pies.",
      foto_perfil: "assets/equipo/sofia-perfil.jpg",
      trabajos_fotos: [
        "assets/equipo/sofia-1.jpg",
        "assets/equipo/sofia-2.jpg",
        "assets/equipo/sofia-3.jpg"
      ],
      activo: true
    }
  ],

  // Reseñas iniciales aprobadas (las nuevas entran como "pendiente")
  resenas_iniciales: [
    {
      resena_id: "rev-1",
      salon_id: "aura-maria-01",
      manicurista_id: "mani-1",
      servicio_id: "srv-acrilicas",
      autor: "Mariana P.",
      estrellas: 5,
      comentario: "Valentina tiene unas manos increíbles, súper paciente y delicada. Mis acrílicas quedaron hermosas.",
      estado: "aprobada",
      fecha: "2026-11-28"
    },
    {
      resena_id: "rev-2",
      salon_id: "aura-maria-01",
      manicurista_id: "mani-2",
      servicio_id: "srv-semi",
      autor: "Daniela R.",
      estrellas: 5,
      comentario: "El trato es muy especial, te hacen sentir como en casa y el semipermanente me dura intacto.",
      estado: "aprobada",
      fecha: "2026-11-30"
    }
  ]
};