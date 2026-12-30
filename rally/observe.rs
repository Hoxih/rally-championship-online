// Included only in the disposable Web build, at programs::race_events::race_ended.
// Observe the settled result once. No references cross the worker boundary.
fn report_stage(o: Owners<'static>, results: &rc2k_program::results::RaceResults) {
    use rc2k_core::menu::flow::RaceKind;
    use rc2k_program::results::Outcome;
    if results.outcome != Outcome::Finished || results.cars.len() != 1
        || !crate::drive::pilot::counts(0) || crate::mods::rows().iter().any(|m| m.in_force)
        || o.data.cheats.read().cheats != 0
    {
        return;
    }
    let race = o.race.shared.state.data();
    let settings = &race.settings;
    // The pack index identifies the same physical course in all four menus.
    // Event order differs between Arcade and the rallies. Check the actual track.
    let tables = o.system.records().stage_tables();
    let Some(course) = tables.trak_pak.tracks.iter()
        .position(|track| track.stage == settings.stage) else { return; };
    let kind = settings.run_kind;
    let level = if kind == RaceKind::Arcade.word() {
        let (index, stage) = o.menus.play.arcade.position();
        if index > 5 || !(1..=6).contains(&stage) { return; }
        let Ok(row) = tables.level_table(index)
            .and_then(|t| t.row(&tables, stage))
            .and_then(|r| r.record(&tables)) else { return; };
        if row.event_slot() as usize != course { return; }
        index + 1
    } else if [RaceKind::SingleRally, RaceKind::Championship, RaceKind::TimeTrial]
        .iter().any(|mode| mode.word() == kind)
    {
        (course / 6 + 1) as u32
    } else {
        return;
    };
    let stage = course % 6 + 1;
    let n = o.menus.screens.event.read().current_player;
    let Some(driver) = crate::game_data::player::player(&o.data.slots, n) else { return; };
    let p = driver.get();
    let time = results.cars[0].total_ms;
    if time == 0 || p.time.checked_mul(10) != Some(time) {
        return;
    }
    // Emscripten forwards this line from the worker to Module.printErr.
    eprintln!(
        "RALLY2 {kind} {level} {stage} {course} {} {} {time} {} {} {}",
        p.car_number, p.class, settings.direction, p.tyre, settings.stage
    );
}
