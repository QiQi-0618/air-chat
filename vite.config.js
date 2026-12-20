export default {
  server: {
    proxy: {
      '/api': {
        target: 'https://api.deepseek.com',
        changeOrigin: true,
        rewrite: function(p){ return p.replace(/^\/api/, ''); }
      }
    }
  }
};
