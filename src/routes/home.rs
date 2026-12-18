use topcoat::{Result, context::Cx, router::page, view::View};

use crate::view;

#[page("/")]
pub async fn home(cx: &Cx) -> Result<impl View> {
    Ok(view::page(cx))
}
