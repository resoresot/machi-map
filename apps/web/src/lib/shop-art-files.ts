export const shopArtFiles = import.meta.glob<string>('./shop-art/*.webp', {
  eager: true, query: '?url', import: 'default',
});
