// Scheda degli 8 Margallo's Bros: X-mas Zombie Nightmare 2026
// Un solo motore di gioco, 8 modalità diverse a seconda del personaggio scelto.

export const CHARACTERS = [
  {
    id: "gygucyfer",
    name: "gygucyfer",
    style: "Mario Bros",
    description: "Nerd anni '80, stile Marty McFly retro-futuro",
    speed: 105,         // medio-bassa
    jumpForce: 265,     // salto con colpetto di reni
    jumpType: "hip",
    attack1: "stomp",   // salta in testa al nemico
    attack2: "grabThrow", // raccoglie e scaglia il nemico
    starAttack: "invincibleDash", // invincibile, più veloce, lancia via al passaggio
    bonus: "synthPlay",
    colorPrimary: "#2e70a8", // blu denim anni '80
    colorAccent: "#e83a48"
  },
  {
    id: "norppaKid",
    name: "norppa kid",
    style: "Bonk's Adventure",
    description: "Tappetto, stile cavernicolo",
    speed: 135,         // un po' più veloce
    jumpForce: 255,
    jumpType: "bonkSpin", // rotea: se girato di testa schiaccia i nemici
    attack1: "flipKick",  // calcio che ribalta
    attack2: "grabThrow", // raccoglie e scaglia
    starAttack: "angryStompWave", // incavolato, fa saltare tutti
    bonus: "kisses",
    colorPrimary: "#c48a62",
    colorAccent: "#f4c24e"
  },
  {
    id: "uncleCocker",
    name: "uncle cocker",
    style: "Double Dragon",
    description: "Alto, cavernicolo di mezza età in mutande",
    speed: 85,          // lento
    jumpForce: 300,     // salto alto
    jumpType: "high",
    attack1: "lowSlap", // sberlone basso istantaneo e letale
    attack2: "fartStun", // (carica) piccola scorreggia loffa: ferma tutti per un attimo
    starAttack: "powerNap", // dorme 3s e al risveglio dormono tutti i nemici
    bonus: "swordfish",
    colorPrimary: "#f2c6a2",
    colorAccent: "#eef6ff"
  },
  {
    id: "mauru",
    name: "mauru",
    style: "Final Fight",
    description: "Alto, rasato bianco, occhiali, corazza Optimus Prime",
    speed: 145,         // medio-alta
    jumpForce: 250,     // medio
    jumpType: "normal",
    attack1: "slap",    // sberla
    attack2: "launchKick", // (carica) calcio che fa volare via i nemici
    starAttack: "truckMode", // si trasforma in camion e spazza via da un lato
    bonus: "skate",
    colorPrimary: "#e83a48",
    colorAccent: "#2e70a8"
  },
  {
    id: "grumpyVic",
    name: "grumpy vic",
    style: "Metal Slug",
    description: "Capelli bianchi, occhialoni da impiegato coreano",
    speed: 105,         // medio-bassa
    jumpForce: 250,     // medio
    jumpType: "normal",
    attack1: "slowBonk", // papagno (colpo lento dall'alto)
    attack2: "shotgun",  // fucilata a piombini
    starAttack: "grenade", // lancia granata ad area
    bonus: "invoice",    // fattura
    colorPrimary: "#58667c",
    colorAccent: "#ff8838"
  },
  {
    id: "tatonzula",
    name: "tatonzula",
    style: "Oddworld",
    description: "Alto, figo, capello lungo, minimal millennial, cuffie e bibita",
    speed: 120,         // medio
    jumpForce: 0,       // non salta: si teletrasporta alla piattaforma sopra
    jumpType: "blinkUp",
    attack1: "none",    // non attacca
    attack2: "camouflage", // (carica) mimesi pianta: i nemici passano e tornano indietro
    starAttack: "possessExplode", // controlla un nemico e lo fa esplodere
    bonus: "makeSnow",
    colorPrimary: "#242b3a",
    colorAccent: "#6ed6e0"
  },
  {
    id: "ninocchio",
    name: "ninocchio",
    style: "Metal Gear Solid",
    description: "Teenager brat",
    speed: 165,         // veloce
    jumpForce: 205,     // basso ma veloce
    jumpType: "quickLow",
    attack1: "plantMine", // piazza mine
    attack2: "escapeSprint", // scappa più veloce dai nemici e dalle mine
    starAttack: "flameFart", // scoreggia lanciafiamme da dietro
    bonus: "woodMode",
    colorPrimary: "#70422a",
    colorAccent: "#f4c24e"
  },
  {
    id: "gabor",
    name: "gabor",
    style: "Stile unico",
    description: "Alto, stiloso un po' clunky, total white",
    speed: 165,         // veloce
    jumpForce: 300,     // alto
    jumpType: "high",
    attack1: "calmHug", // abbraccia il nemico calmandolo, poi se ne va
    attack2: "rainbowVomit", // (carica) vomitazza arcobaleno
    starAttack: "kungFuKenshiro", // karate/kung fu, alcuni esplodono al tocco
    bonus: "fly",
    colorPrimary: "#eef6ff",
    colorAccent: "#d64eb6"
  }
];

export const CHARACTER_MAP = Object.fromEntries(
  CHARACTERS.map((c) => [c.id, c])
);