<script lang="ts" setup>
import LegalLinks from "../components/legal/LegalLinks.vue";
</script>

<template>
  <div>
    <!-- PROTOTYPE (wayfinder #1428): min-height instead of a fixed height, so a page taller than
         the window (the Challenge start page with its consent text) pushes the footer down
         instead of running under the legal links -->
    <main class="flex min-h-[calc(100vh-64px)] flex-col">
      <router-view />
    </main>
    <footer class="py-4">
      <LegalLinks />
    </footer>
  </div>
</template>
