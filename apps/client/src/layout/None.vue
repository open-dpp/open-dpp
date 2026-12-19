<script lang="ts" setup>
import LegalLinks from "../components/legal/LegalLinks.vue";
</script>

<template>
  <div>
    <!-- A minimum height, so a page taller than the window, such as the Challenge start page
         with its consent text, pushes the legal links down instead of running under them -->
    <main class="flex min-h-[calc(100vh-64px)] flex-col">
      <router-view />
    </main>
    <footer class="py-4">
      <LegalLinks />
    </footer>
  </div>
</template>
