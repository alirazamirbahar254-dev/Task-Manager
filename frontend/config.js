// //for urls
// MCP_OAUTH_ISSUER="http://localhost:3000";
// const MCP_OAUTH_ISSUER = "https://task-manager-ten-lac.vercel.app";
// const FRONTEND_URL = "https://task-manager-frontend-plum-alpha.vercel.app";

// const front_url = "127.0.0.1";
// const front_localhost = "localhost";
// const back_localhost = "http://localhost:3000";
// const back_vercel = "https://task-manager-ten-lac.vercel.app";
// let api_base_url;

// if(window.location.hostname === front_url || window.location.hostname === front_localhost){
//     api_base_url = back_localhost
// }else {
//     api_base_url = back_vercel 
// }

// export default api_base_url;

const front_url = "127.0.0.1";
const front_localhost = "localhost";

const back_localhost = "http://localhost:3000";
const back_vercel = "https://task-manager-ten-lac.vercel.app";

let api_base_url;

if (
    window.location.hostname === front_url ||
    window.location.hostname === front_localhost
) {
    api_base_url = back_localhost;
} else {
    api_base_url = back_vercel;
}

export default api_base_url;