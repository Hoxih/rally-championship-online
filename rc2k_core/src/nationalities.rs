//! Stable country IDs, built-in names, and original direct-colour flag artwork.
//! IDs 0..39 and their resources are unchanged. New IDs are append-only.
use crate::gfx::glyphs::Glyph;
pub const ORIGINAL_COUNT: u32 = 40;
pub const COUNT: u32 = 54;
pub const NEW_FLAG_BASE: u32 = 0x10000;
pub const NAME_FIRST: u32 = 0x2B00;
pub const WIDTH: u32 = 25;
pub const HEIGHT: u32 = 23;
pub const NEW_COUNTRIES: [(&str, &[u8]); 14] = [
    ("CL", b"chile"), ("PE", b"peru"), ("BO", b"bolivia"), ("UY", b"uruguay"),
    ("PY", b"paraguay"), ("CO", b"colombia"), ("EC", b"ecuador"), ("VE", b"venezuela"),
    ("CR", b"costa rica"), ("PA", b"panama"), ("GT", b"guatemala"),
    ("SV", b"el salvador"), ("HN", b"honduras"), ("NI", b"nicaragua"),
];
const RGBA: &[u8] = include_bytes!("../../assets/flags/latin_america.rgba");
pub fn name_id(n: u32) -> Option<u32> {
    if n < ORIGINAL_COUNT { Some(0x57D + n) }
    else if n < COUNT { Some(NAME_FIRST + n - ORIGINAL_COUNT) } else { None }
}
pub fn own_name(id: u32) -> Option<&'static [u8]> {
    NEW_COUNTRIES.get(id.checked_sub(NAME_FIRST)? as usize).map(|(_, name)| *name)
}
pub fn flag_sprite(n: u32) -> u32 {
    if n < ORIGINAL_COUNT { 0x1C + n }
    else if n < COUNT { NEW_FLAG_BASE + n - ORIGINAL_COUNT } else { 0x1C }
}
/// Encode the embedded RGBA artwork in the same direct-colour RLE as the original sprites.
/// `convert` is the current surface's component-to-pixel conversion (16 or 32 bits).
pub fn flag_glyphs(pixel_size: u32, convert: &mut dyn FnMut(u32) -> u32) -> Vec<Glyph> {
    assert!(pixel_size == 2 || pixel_size == 4);
    RGBA.chunks_exact((WIDTH * HEIGHT * 4) as usize).map(|rgba| {
        let mut data = Vec::new();
        data.extend(pixel_size.wrapping_neg().to_le_bytes());
        for v in [1u16, 4, 23, 15] { data.extend(v.to_le_bytes()); }
        for y in 4..19 {
            data.extend(&23u32.to_le_bytes()[..pixel_size as usize]);
            data.extend(&0u32.to_le_bytes()[..pixel_size as usize]);
            for x in 1..24 {
                let at = (y * WIDTH as usize + x) * 4;
                let rgb = (rgba[at] as u32) << 16 | (rgba[at+1] as u32) << 8 | rgba[at+2] as u32;
                data.extend(&convert(rgb).to_le_bytes()[..pixel_size as usize]);
            }
            data.extend(&0u32.to_le_bytes()[..pixel_size as usize]);
        }
        Glyph { x:0, y:0, width:WIDTH, height:HEIGHT, warnings:0, data }
    }).collect()
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn flag_pack_renders_through_the_real_blitter_with_transparent_margins() {
        use crate::gfx::{blit, raster};
        let glyphs = flag_glyphs(4, &mut |v| v);
        assert_eq!(glyphs.len(), (COUNT - ORIGINAL_COUNT) as usize);
        for glyph in &glyphs {
            let mut pixels = vec![0x55u8; (WIDTH * HEIGHT * 4) as usize];
            blit::blit_glyph(&glyph.data.as_slice(), 0, 0, &|_| panic!("no palette"),
                &raster::Surface { bits:32, bytes_per_pixel:4, pitch:(WIDTH*4) as i32 },
                &raster::Clip { left:0, top:0, right:WIDTH as i32, bottom:HEIGHT as i32 },
                &mut blit::Scratch::default(), &mut |at,b| pixels[at as usize..at as usize+b.len()].copy_from_slice(b)).unwrap();
            assert_eq!(&pixels[..4], &[0x55;4]);
            assert_ne!(&pixels[((5*WIDTH+2)*4) as usize..((5*WIDTH+2)*4+4) as usize], &[0x55;4]);
        }
    }
    // Built-in country names use a separate reserved range, beyond mod/program text IDs.
    /// The menu country's string, including names not supplied by the original language file.
    #[test]
    fn nationalities_are_resolved_by_the_main_string_table() {
        let id = crate::nationalities::name_id(40).unwrap();
        assert_eq!(crate::strings::table::Source::of(id, || false), crate::strings::table::Source::Own);
        assert_eq!(crate::strings::own::text(0x2B00, None), Some(&b"chile"[..]));
    }

    #[test]
    fn old_ids_and_new_catalogue_are_stable() {
        for n in 0..40 { assert_eq!(name_id(n),Some(0x57D+n)); assert_eq!(flag_sprite(n),28+n); }
        assert_eq!(name_id(40),Some(NAME_FIRST)); assert_eq!(own_name(NAME_FIRST),Some(&b"chile"[..]));
        assert_eq!(flag_sprite(40), NEW_FLAG_BASE); assert_eq!(name_id(COUNT),None);
        assert_eq!(RGBA.len(), (WIDTH*HEIGHT*4*(COUNT-ORIGINAL_COUNT)) as usize);
    }
}
