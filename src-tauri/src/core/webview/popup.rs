// YoonSpace - A lightweight browser for Engineers
// Copyright (C) 2026 Kana Wesley Yamada
//
// This program is free software: you can redistribute it and/or modify
// it under the terms of the GNU General Public License as published by
// the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.
//
// This program is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
// GNU General Public License for more details.
//
// You should have received a copy of the GNU General Public License
// along with this program.  If not, see <https://www.gnu.org/licenses/>.

use tauri::AppHandle;

pub(super) fn attach_popup_handler(
    parent_wv: &webkit2gtk::WebView,
    app_handle: &AppHandle,
    tab_id: &str,
) {
    use gtk::prelude::*;
    use webkit2gtk::{
        NavigationPolicyDecisionExt, PolicyDecisionExt, SettingsExt, URIRequestExt, WebViewExt,
    };

    let app_popup = app_handle.clone();
    let tab_id_popup = tab_id.to_string();

    parent_wv.connect_create(move |wv, nav_action| {
        if let Some(req) = nav_action.request() {
            if let Some(uri) = req.uri() {
                let uri_str = uri.as_str();
                if !uri_str.is_empty() && uri_str != "about:blank" {
                    let manager = crate::core::shield::get_shield_manager();
                    if manager.is_enabled() {
                        let (should_block, category) =
                            manager.check_url_categorized(uri_str, "", "subdocument");
                        if should_block || manager.is_aggressive_sandbox() {
                            crate::commands::shield::record_and_emit_block(
                                &app_popup,
                                &tab_id_popup,
                                uri_str,
                                Some(category),
                                1,
                            );
                            return None;
                        }
                    }
                }
            }
        }

        // Create a related WebView so window.opener, postMessage, cookies, and WebContext are shared
        let popup_wv = webkit2gtk::WebView::with_related_view(wv);
        if let Some(settings) = WebViewExt::settings(&popup_wv) {
            settings.set_enable_page_cache(false);
        }

        let popup_win = gtk::Window::new(gtk::WindowType::Toplevel);
        popup_win.set_default_size(520, 680);
        popup_win.set_position(gtk::WindowPosition::CenterOnParent);
        if let Some(toplevel) = wv.toplevel() {
            if let Ok(parent_win) = toplevel.downcast::<gtk::Window>() {
                popup_win.set_transient_for(Some(&parent_win));
            }
        }

        let header = gtk::HeaderBar::new();
        header.set_show_close_button(true);
        header.set_title(Some("YoonSpace"));
        popup_win.set_titlebar(Some(&header));
        popup_win.set_title("YoonSpace");

        popup_win.add(&popup_wv);

        // Sync popup title & domain subtitle for OAuth security visibility (weak refs avoid GObject cycles)
        let header_title = header.downgrade();
        let win_title = popup_win.downgrade();
        popup_wv.connect_title_notify(move |pv| {
            let title = pv
                .title()
                .map(|t| t.to_string())
                .filter(|t| !t.is_empty())
                .unwrap_or_else(|| "YoonSpace".to_string());
            if let Some(h) = header_title.upgrade() {
                h.set_title(Some(&title));
            }
            if let Some(w) = win_title.upgrade() {
                w.set_title(&title);
            }
        });

        let header_uri = header.downgrade();
        popup_wv.connect_uri_notify(move |pv| {
            let Some(h) = header_uri.upgrade() else { return };
            if let Some(uri) = pv.uri() {
                if let Ok(parsed) = url::Url::parse(uri.as_str()) {
                    if let Some(host) = parsed.host_str() {
                        h.set_subtitle(Some(host));
                        return;
                    }
                }
            }
            h.set_subtitle(None);
        });

        // Show when WebKit signals ready-to-show
        let win_ready = popup_win.downgrade();
        popup_wv.connect_ready_to_show(move |_| {
            if let Some(w) = win_ready.upgrade() {
                w.show_all();
                w.present();
            }
        });

        // Close window cleanly when page calls window.close()
        let win_close = popup_win.downgrade();
        popup_wv.connect_close(move |_| {
            if let Some(w) = win_close.upgrade() {
                w.close();
            }
        });

        // Apply HTTPS upgrade inside the popup (matching main webview NavigationAction behavior)
        popup_wv.connect_decide_policy(move |pv, decision, decision_type| {
            if decision_type == webkit2gtk::PolicyDecisionType::NavigationAction {
                if let Some(nav_dec) =
                    decision.dynamic_cast_ref::<webkit2gtk::NavigationPolicyDecision>()
                {
                    #[allow(deprecated)]
                    let req_opt = nav_dec
                        .navigation_action()
                        .and_then(|na| na.request())
                        .or_else(|| nav_dec.request());
                    if let Some(req) = req_opt {
                        if let Some(uri) = req.uri() {
                            let uri_str = uri.as_str();
                            let manager = crate::core::shield::get_shield_manager();
                            if manager.is_enabled()
                                && manager.is_upgrade_https()
                                && uri_str.starts_with("http://")
                                && !uri_str.starts_with("http://localhost")
                                && !uri_str.starts_with("http://127.0.0.1")
                            {
                                let upgraded = format!("https://{}", &uri_str[7..]);
                                decision.ignore();
                                pv.load_uri(&upgraded);
                                return true;
                            }
                        }
                    }
                }
            }
            false
        });

        // Allow nested popups if an auth provider opens a secondary popup
        attach_popup_handler(&popup_wv, &app_popup, &tab_id_popup);

        Some(popup_wv.upcast())
    });
}
