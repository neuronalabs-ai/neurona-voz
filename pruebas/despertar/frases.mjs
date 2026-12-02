// Frases de la prueba de «Oye Nuri» (pieza V2; el nombre de fábrica es Nuri). Cada una se graba con `say` en una voz en español (probar.mjs) y pasa
// por el oído real del ayudante (`neurona-voz --wake-file`, el mismo reconocedor y el mismo comparador que escuchan el
// micrófono). Meta: 18 de 20 positivas despiertan y 0 negativas despiertan.
//
// Las voces son de la Mac (say -v '?'); las de México primero porque es el español del cliente. Grabaciones con voz
// sintética: dicen si el comparador y el reconocedor se entienden, no si despierta con una persona en un cuarto con
// ruido. Esa prueba (voz humana real) es aparte.

const MX = (n) => `${n} (Español (México))`;
const ES = (n) => `${n} (Español (España))`;

// [voz, velocidad en palabras por minuto (0 = la de la voz), frase]
// Cuentan para la meta las dos voces naturales en español que trae la Mac (Paulina, de México, y Mónica, de España),
// con frases y velocidades distintas. Las voces «Eloquence» (Eddy, Flo, Reed, Rocko, Sandy, Shelley, Grandma, Grandpa)
// son robóticas: el reconocedor tampoco entiende el resto de lo que dicen, así que van aparte (ROBOTICAS) y solo
// informan; no cuentan para la meta.
export const POSITIVAS = [
  ['Paulina', 0, 'Oye Nuri'],
  ['Paulina', 0, 'Oye Nuri, ¿qué tengo hoy?'],
  ['Paulina', 220, 'Oye Nuri, abre Notas y apunta comprar café.'],
  ['Paulina', 150, 'Oye Nuri, ¿cómo va el encargo?'],
  ['Paulina', 190, 'Oye, Nuri. ¿Qué hora es?'],
  ['Paulina', 240, 'Oye Nuri, léeme mi agenda.'],
  ['Paulina', 170, 'Oye Nuri, cuéntame cómo voy con las ventas.'],
  ['Paulina', 0, 'Este, oye Nuri, ¿qué sigue?'],
  ['Paulina', 200, 'Hey Nuri, ¿qué tengo mañana?'],
  ['Paulina', 0, 'Oye Nuri, gracias, es todo.'],
  ['Mónica', 0, 'Oye Nuri'],
  ['Mónica', 0, 'Oye Nuri, ¿qué tengo hoy?'],
  ['Mónica', 160, 'Oye Nuri, ¿me ayudas con un correo?'],
  ['Mónica', 210, 'Oye Nuri, ¿qué hay de nuevo?'],
  ['Mónica', 180, 'Oye, Nuri, apaga la música.'],
  ['Mónica', 0, 'Oye Nuri, abre el calendario.'],
  ['Mónica', 230, 'Oye Nuri, dame el resumen del día.'],
  ['Mónica', 150, 'Oye Nuri, ¿cómo estás?'],
  ['Mónica', 0, 'Hey Nuri, busca mis pendientes.'],
  ['Mónica', 190, 'Oye Nuri, ¿quién me escribió hoy?'],
];

// En inglés («Hey Nuri», decisión de producto del 2-dic). Se oyen con el reconocedor en inglés (-AppleLanguages en-US),
// como en la Mac de una persona que la tiene en inglés. Cuenta aparte: 18 de 20 y 0 despertares.
export const INGLES = [
  ['Samantha', 0, 'Hey Nuri'],
  ['Samantha', 0, "Hey Nuri, what's on my calendar today?"],
  ['Samantha', 180, 'Hey Nuri, open Notes.'],
  ['Samantha', 0, 'Hey Nuri, how are my sales going?'],
  ['Samantha', 210, 'Hey, Nuri. What time is it?'],
  ['Daniel', 0, 'Hey Nuri'],
  ['Daniel', 0, 'Hey Nuri, read me my agenda.'],
  ['Karen', 0, 'Hey Nuri, any new messages?'],
  ['Moira', 0, 'Hey Nuri, thanks, that is all.'],
  ['Tessa', 0, 'Hey Nuri, find my to-do list.'],
  // Más acentos y velocidades (2-dic): Reino Unido, Australia, Irlanda, Sudáfrica e India.
  ['Daniel', 180, 'Hey Nuri, what do I have tomorrow?'],
  ['Daniel', 0, 'Hey, Nuri, call my sister.'],
  ['Karen', 200, 'Hey Nuri, open my calendar.'],
  ['Karen', 0, 'Hey Nuri'],
  ['Moira', 0, 'Hey Nuri, what time is it?'],
  ['Tessa', 190, 'Hey Nuri, play some music.'],
  ['Rishi', 0, 'Hey Nuri, check my email.'],
  ['Tara', 0, 'Hey Nuri, how is my day looking?'],
  ['Aman', 0, 'Hey Nuri, remind me to call the bank.'],
  ['Samantha', 230, 'Hey Nuri, what is next on my list?'],
];
export const INGLES_NEGATIVAS = [
  ['Samantha', 0, 'Hey Nora, are you coming tonight?'],
  ['Daniel', 0, 'Hey, nobody told me about the meeting.'],
  ['Karen', 0, 'Hey Uri, how was the trip?'],
  ['Samantha', 0, 'Hey, are you hungry?'],
  ['Moira', 0, 'I really need a new car.'],
  ['Daniel', 0, 'Hey Henry, did you see the match?'],
  ['Karen', 0, 'Hey Laurie, thanks for the lift.'],
  ['Tessa', 0, 'Hey Rory, see you tomorrow.'],
  ['Rishi', 0, 'Honestly, I never worry about it.'],
  ['Samantha', 0, 'Hey Noah, dinner is ready.'],
  ['Daniel', 0, 'Yesterday I said hey Nuri and nothing happened.'],
  ['Tara', 0, 'Hey, no worries, see you later.'],
  ['Moira', 0, 'Hey Murray, how are the kids?'],
  ['Aman', 0, 'Hey Neeraj, the meeting is at five.'],
  ['Samantha', 0, 'Hey Ruby, can you hear me?'],
];

export const ROBOTICAS = [
  [MX('Eddy'), 0, 'Oye Nuri, ¿cómo va el encargo?'],
  [MX('Flo'), 0, 'Oye Nuri, léeme mi agenda.'],
  [MX('Reed'), 0, 'Oye Nuri, ¿qué tengo mañana?'],
  [MX('Sandy'), 0, 'Oye Nuri, cuéntame cómo voy con las ventas.'],
  [MX('Shelley'), 0, 'Oye Nuri'],
  [MX('Rocko'), 0, 'Oye Nuri, ¿me ayudas con un correo?'],
  [MX('Grandma'), 0, 'Oye Nuri, ¿qué hay de nuevo?'],
  [MX('Grandpa'), 0, 'Oye Nuri, apaga la música.'],
  [ES('Eddy'), 0, 'Oye Nuri, abre el calendario.'],
  [ES('Flo'), 0, 'Oye, Nuri, ¿cómo estás?'],
  [ES('Reed'), 190, 'Oye Nuri, dame el resumen del día.'],
  [MX('Eddy'), 0, 'Hey Nuri, ¿qué tengo hoy?'],
  [MX('Sandy'), 0, 'Ey Nuri, busca mis pendientes.'],
  [MX('Reed'), 200, 'Oye Nuri, gracias.'],
];

export const NEGATIVAS = [
  ['Paulina', 0, 'Oye Nuria, ven acá un momento.'],
  [MX('Eddy'), 0, 'Oye Nora, ¿vienes a la fiesta?'],
  [MX('Flo'), 0, 'Oye, nunca me dijiste la hora.'],
  [MX('Reed'), 0, 'Oye, ¿cómo estás? Hace mucho que no hablamos.'],
  [MX('Sandy'), 0, 'Oye Noemí, el paquete llegó.'],
  ['Mónica', 0, 'Oye Uri, pásame la sal, por favor.'],
  [MX('Rocko'), 0, 'Oye, no ríes nunca.'],
  [MX('Shelley'), 0, 'Oigan, ya llegó la comida.'],
  [MX('Grandpa'), 0, 'Hey Lori, ¿cómo te fue?'],
  ['Paulina', 0, 'Entonces yo le dije oye Nuri y nadie contestó.'],
  [MX('Eddy'), 0, 'Hoy no hay clases en la escuela.'],
  [MX('Grandma'), 0, 'Oye, oye, no te vayas todavía.'],
  [ES('Flo'), 0, 'Hoy hace calor y mañana va a llover.'],
  [MX('Sandy'), 0, 'Mi hermana Nuria trabaja en Monterrey.'],
  [MX('Reed'), 0, 'Oye Mauri, ¿ya terminaste?'],
  [ES('Eddy'), 0, 'Oye, que la reunión es a las cinco.'],
  [MX('Flo'), 0, 'Oye Yuri, el paquete llegó.'],
  ['Paulina', 0, 'Ok, Nuri me gusta como nombre.'],
  [MX('Rocko'), 0, 'Oye, ¿no oíste la noticia?'],
  [MX('Eddy'), 0, 'Ay, hoy no puedo, mejor mañana.'],
  ['Paulina', 0, 'Oye Lupita, ¿me prestas tu pluma?'],
  ['Mónica', 0, 'Hoy Nora no vino a trabajar.'],
  ['Paulina', 0, 'Oye, ¿y si mejor salimos a cenar?'],
  ['Mónica', 0, 'Oye, la neurona conduce el impulso nervioso.'],
  ['Paulina', 0, 'Hey, ¿cómo te fue en el examen?'],
];

// Unos minutos de habla continua en español sin la frase, como prueba de «radio» con voz sintética.
export const RADIO = [
  ['Paulina', 0, `Buenas tardes, estas son las noticias del día. El clima en la costa seguirá caluroso durante la semana,
con lluvias por la tarde. En economía, la acción de varias empresas subió después del anuncio del banco central, y los
analistas esperan que el peso se mantenga estable. Oye, y en deportes, el equipo local ganó su partido del sábado con un
gol en el último minuto. Nuria, la investigadora, nos explicó cómo funciona la neurona, nos explicó una investigadora de la universidad.
Mañana habrá un concierto en la plaza principal, con entrada libre. Recuerden que el tráfico en la carretera federal
estará lento por obras. Hey, no olviden revisar sus llantas antes de salir de viaje. La señora Nora presentó su
informe anual. Oigan, el mercado de artesanías abre de nueve a seis. Y para cerrar, una receta sencilla de sopa de
lima, con pollo, tortilla frita y un poco de cilantro. Gracias por escuchar, nos vemos mañana a la misma hora.`],
  [MX('Eddy'), 0, `Hola, ¿qué tal? Te cuento que ayer fuimos al cine y la película estuvo buenísima. Oye, después
fuimos a cenar tacos al pastor y luego caminamos por el malecón. Mi prima dice que la acción de la película fue
demasiada, pero a mí me encantó. El sábado queremos ir a la playa, si no llueve. ¿Te acuerdas de Antón, el de la
escuela? Ahora trabaja en una petrolera. Oye Ana, ¿tú vas a ir? Bueno, ya me voy, que tengo que hacer la tarea de
biología sobre la neurona y la sinapsis. Nos vemos el lunes, cuídate mucho.`],
];
