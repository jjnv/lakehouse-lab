//! ABI mínima para WebAssembly, sin `wasm-bindgen`.
//!
//! El anfitrión reserva memoria con `alloc`, copia la petición JSON en UTF-8,
//! llama a `run(ptr, len)` y recibe `(ptr << 32) | len` del JSON de salida,
//! que lee y libera con `dealloc`.

use std::alloc::{alloc as raw_alloc, dealloc as raw_dealloc, Layout};

#[no_mangle]
pub extern "C" fn alloc(len: usize) -> *mut u8 {
    if len == 0 {
        return std::ptr::NonNull::<u8>::dangling().as_ptr();
    }
    match Layout::array::<u8>(len) {
        // SAFETY: el layout tiene tamaño > 0.
        Ok(layout) => unsafe { raw_alloc(layout) },
        Err(_) => std::ptr::null_mut(),
    }
}

/// # Safety
/// `ptr` y `len` deben provenir de `alloc` o de `run` y liberarse una sola vez.
#[no_mangle]
pub unsafe extern "C" fn dealloc(ptr: *mut u8, len: usize) {
    if len == 0 || ptr.is_null() {
        return;
    }
    if let Ok(layout) = Layout::array::<u8>(len) {
        raw_dealloc(ptr, layout);
    }
}

/// # Safety
/// `ptr` debe apuntar a `len` bytes válidos reservados con `alloc`.
#[no_mangle]
pub unsafe extern "C" fn run(ptr: *const u8, len: usize) -> u64 {
    let input = std::slice::from_raw_parts(ptr, len);
    let output = match std::str::from_utf8(input) {
        Ok(text) => crate::run(text),
        Err(_) => r#"{"ok":false,"error":{"code":"INPUT","detail":"UTF-8 inválido"}}"#.to_string(),
    };
    let bytes = output.into_bytes();
    let out_len = bytes.len();
    let out_ptr = alloc(out_len);
    if out_ptr.is_null() {
        return 0;
    }
    std::ptr::copy_nonoverlapping(bytes.as_ptr(), out_ptr, out_len);
    ((out_ptr as u64) << 32) | out_len as u64
}
