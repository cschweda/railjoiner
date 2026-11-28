<script setup lang="ts">
useHead({ title: 'railjoiner: plan an N-scale layout in your browser' })
</script>

<template>
  <main class="landing">
    <div class="landing-top">
      <span>railjoiner.com</span>
      <span class="lb" style="font-size: 17px">N scale · 1:160</span>
    </div>
    <h1>railjoiner</h1>
    <p class="tag">
      plan the layout.<br />
      build the benchwork.<br />
      <span style="color: var(--mu)">run the trains.</span>
    </p>
    <p>
      Railjoiner is a free, open source planner for N-scale model railroad layouts. It runs in your
      browser: there is no account, nothing to install, and your layouts stay on your own computer.
    </p>
    <NuxtLink class="primary" to="/app/plan">open the planner</NuxtLink>

    <h2>what works today</h2>
    <p>
      The track editor. Lay sectional track from Atlas Code 80 or Kato Unitrack, piece by piece,
      with the mouse or entirely from the keyboard. Pieces join where their ends meet. Flex track
      bends to fit, with easements, and track can climb and cross over itself with the grade and
      clearance checked. The parts list counts what the plan uses, turns it into packs to buy with
      the makers' part numbers, and subtracts what you already own. Start from one of a handful of
      premade layouts, and get a frame drawing and a cut list for the table underneath. Then wire it
      and run a train on it with a modeled power pack: gaps, dead track and short circuits behave as
      they would on the real thing. Watch it from above, from trackside in 3D, or from the cab. Add
      foam hills, lakes, buildings and trees; tunnels and bridges are worked out for you, and each
      foam layer prints as a full-size cutting template.
    </p>
    <h2>what is planned</h2>
    <p>More premade layouts, roads, better-looking trains and buildings, and photo renders.</p>
    <h2>good to know</h2>
    <p>
      Layouts are saved in this browser only. Export a copy from the planner to keep one safe or to
      move it to another computer. Part numbers and dimensions are still being checked against the
      makers' catalogs; the parts list marks the ones not yet verified.
    </p>
    <p>
      The site counts page views with Plausible, which uses no cookies and collects no personal
      data. Nothing about your layouts is sent anywhere.
    </p>
    <p class="lb" style="font-size: 15px">
      free and open source under the MIT license ·
      <a href="https://github.com/cschweda/railjoiner">source on GitHub</a>
    </p>
  </main>
</template>
