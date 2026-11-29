use axum::{routing::get, Json, Router};
use serde::Serialize;

#[derive(Serialize)]
struct PingResponse {
    status: &'static str,
}

async fn ping() -> Json<PingResponse> {
    Json(PingResponse { status: "ok" })
}

#[tokio::main]
async fn main() {
    dotenvy::dotenv().ok();

    // No literal fallback: the port must come from the environment (or .env).
    let port = std::env::var("PORT").expect("PORT must be set (see .env.example)");

    let app = Router::new().route("/ping", get(ping));

    let addr = format!("0.0.0.0:{}", port);
    let listener = tokio::net::TcpListener::bind(&addr)
        .await
        .unwrap_or_else(|e| panic!("cannot bind {addr}: {e}"));

    println!("Serveur démarré sur http://{}", addr);
    axum::serve(listener, app).await.unwrap();
}