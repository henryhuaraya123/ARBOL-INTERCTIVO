# 🎄 Árbol de Navidad Interactivo 3D Pro - Experiencia de Lujo 🎄

Este proyecto es una experiencia inmersiva excepcional que combina **React**, **Three.js (R3F)** e **Inteligencia Artificial** de última generación para crear un árbol de navidad interactivo premium. No es solo un adorno digital; es una galería de recuerdos dinámica donde cada adorno es una memoria capturada en una "Polaroid" flotante.

![Estado del Proyecto](https://img.shields.io/badge/Estado-Producci%C3%B3n-gold?style=for-the-badge&logo=react)
![Tecnología](https://img.shields.io/badge/Tecnolog%C3%ADa-Vite%20%2B%20ThreeJS-00d8ff?style=for-the-badge&logo=vite)

---

## ✨ Características Estelares

*   **💎 Visuales Cinematográficos:** Más de 15,000 partículas brillantes, efectos de post-procesamiento bloom y luces dinámicas que reaccionan a la música y al ambiente.
*   **🖐️ Control Gestual por AI:** Controla el árbol sin tocar la pantalla. Gracias a **MediaPipe**, puedes armar, desarmar o rotar el árbol con simples movimientos de tus manos frente a la cámara.
*   **🎞️ Modo Cinta de Película (Film Strip):** Una galería tipo cine que desliza tus fotos personales en una cinta infinita con un diseño de lujo.
*   **⏳ Salto en el Tiempo:** Activa el modo "Time Jump" para ver el árbol girar a velocidades hiperespaciales con efectos de estela luminosa.
*   **🖼️ Portarretratos Automático:** En modo de espera, el sistema cicla tus fotos automáticamente con animaciones suaves de entrada y salida.
*   **📹 Soporte de Cámara IP/DroidCam:** Úsalo como una instalación profesional usando tu teléfono como cámara remota (Capa IP).

---

## 🚀 Instalación y Configuración

Sigue estos pasos para tener tu árbol funcionando en minutos:

### 1. Clonar e Instalar
```bash
# Instalar dependencias
npm install
```

### 2. Estructura de Fotos
Para que tus recuerdos aparezcan en el árbol, debes colocarlos en la carpeta:
`src/photos/`

*   **Foto Principal (Estrella):** Nombra una foto como `top.jpg`. Aparecerá en el centro o estrella si el diseño lo soporta.
*   **Fotos de Recuerdos:** Simplemente arroja tus archivos `.jpg`, `.png` o `.webp` en `src/photos/`. El sistema las detectará y cargará **automáticamente**.

> **Nota:** La carpeta `src/photos` está ignorada en Git por defecto para proteger tu privacidad.

### 3. Ejecutar
```bash
npm run dev
```

---

## 🖐️ Guía de Gestos de Control

Asegúrate de estar frente a tu cámara para usar estos comandos inteligentes:

| Gesto | Acción | Descripción |
| :--- | :--- | :--- |
| **✊ Puño Cerrado** | **Armar Árbol** | Reúne todas las partículas y fotos para formar el árbol perfecto. |
| **🖐️ Palma Abierta** | **Dispersar** | Explota el árbol en una lluvia de luces y recuerdos. |
| **🤘 Cuernos (I Love You)**| **Modo Galería** | Abre la cinta de película cinematográfica con todas tus fotos. |
| **✌️ Victoria/Paz** | **Time Jump** | Activa la rotación hiperespacial y efectos visuales intensos. |
| **👍 Pulgar Arriba** | **Modo Espera** | Activa el modo Portarretratos (Auto-Pilot). |
| **☝️ Índice Arriba** | **Interacción** | Vuelve al modo de control gestual manual. |

---

## 🛠️ Configuración Avanzada

Puedes personalizar casi todo en `src/App.tsx` dentro del objeto `CONFIG`:

```typescript
const CONFIG = {
  counts: {
    foliage: 15000,   // Número de hojas (partículas)
    ornaments: 300,   // Número de fotos/polaroids
  },
  colors: {
    emerald: '#004225', // Color principal de la estructura
    gold: '#FFD700',    // Color de los acentos
  },
  cameraUrl: 'http://TU_IP:4747/video' // URL para usar DroidCam
};
```

---

## 📄 Créditos y Licencia

Diseñado con ❤️ para la familia y amigos. 
Basado en React Three Fiber y MediaPipe Vision.

**¡Felices Fiestas! 🎄✨**
