// "Ignored Build Step" de Vercel (vercel.json): solo la rama `production` se publica.
// Vercel saltea el build si sale con 0 y lo hace si sale con 1.
const ref = process.env.VERCEL_GIT_COMMIT_REF;
const deploy = ref === 'production';
console.log(deploy ? 'Rama production: se publica.' : `Rama ${ref || 'desconocida'}: no se publica.`);
process.exitCode = deploy ? 1 : 0;
