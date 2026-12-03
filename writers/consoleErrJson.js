/*
destiné aux environnements non interactifs (non dev) où le but est de stocker les logs (et non de les consulter directement en temps réel) dans une stream json line delimited. C'est pourquoi on fait la sérialisation nous-même car sinon la console le fait parfois sur plusieurs lignes pour un log comme pour les erreurs
*/
const AbcStringify = require("abc-stringify");
const ss = new AbcStringify();

/*
taille maximale d'une ligne de log : journald coupe une ligne au-delà de LineMax (48 Ko par défaut) en plusieurs entrées,
dont seule la première est du json (les suivantes arrivent illisibles, et une par une, dans le collecteur de logs).
Au-delà, les attributs volumineux de data sont remplacés par leur taille, et si ça ne suffit pas, le log est réduit à
son message et à la liste des attributs de data.
*/
const MAX_LINE_BYTES = 32 * 1024;
const MAX_ATTR_LENGTH = 4 * 1024;
const MAX_MESSAGE_LENGTH = 2 * 1024;

const byteLength = (str) =>
  typeof Buffer !== "undefined" ? Buffer.byteLength(str) : str.length * 3;

const truncate = (str, max) =>
  str && str.length > max
    ? str.slice(0, max) + `… <tronqué : ${str.length} caractères>`
    : str;

const serialize = (log) => {
  const line = ss.stringify(log);
  if (byteLength(line) <= MAX_LINE_BYTES) return line;

  const { name, level, message, error, data } = log;
  const truncatedData = {};
  if (data && typeof data === "object") {
    Object.keys(data).forEach((key) => {
      const value = ss.stringify(data[key]);
      truncatedData[key] =
        value && value.length > MAX_ATTR_LENGTH
          ? `<tronqué : ${value.length} caractères>`
          : data[key];
    });
  }
  const reduced = ss.stringify({
    name,
    level,
    message: truncate(message, MAX_MESSAGE_LENGTH),
    error,
    data: truncatedData,
    truncated: { length: line.length },
  });
  if (byteLength(reduced) <= MAX_LINE_BYTES) return reduced;

  return ss.stringify({
    name,
    level,
    message: truncate(message, MAX_MESSAGE_LENGTH),
    error: error && {
      name: error.name,
      message: truncate(error.message, MAX_MESSAGE_LENGTH),
      stack: truncate(error.stack, MAX_ATTR_LENGTH),
    },
    truncated: {
      length: line.length,
      dataKeys: data && typeof data === "object" ? Object.keys(data) : [],
    },
  });
};

module.exports = ({ name, time, diff, level, data: logs }) => {
  let messages = [];
  let data;
  let error;
  logs.forEach((log) => {
    // concatène toutes les strings dans "message"
    if (typeof log === "string") return messages.push(log);
    // affecte la première erreur à error
    if (!error && log instanceof Error) error = log;
    // flatten tous les objets dans data (y compris les erreurs pour avoir les meta données)
    data = Object.assign(data || {}, log);
  });
  console.error(
    serialize({ name, level, message: messages.join(" | "), error, data }) +
      "\n"
  );
};
