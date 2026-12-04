const KEY = "lires.theme";
const QUERY = "(prefers-color-scheme: dark)";

export const PREPAINT_SCRIPT = `try{var c=localStorage.getItem("${KEY}");var d=c==="dark"||(c!=="light"&&window.matchMedia&&window.matchMedia("${QUERY}").matches);document.documentElement.classList.toggle("dark",!!d)}catch(e){}`;
