/**
 * RAINPACK — Global Product & 3D Asset Configuration (file:// & http:// compatible)
 */
window.RAINPACK_PRODUCTS = {
  backpack: {
    id: 'backpack',
    indexLabel: 'THE RAINPACK / 01',
    modelTitle: 'MODEL 1. BACKPACK STYLE',
    name: 'RAINPACK Drawstring Backpack',
    modelUrl: 'models/rainpack1.fbx',
    bundleScript: 'models/rainpack1-bundle.js',
    modelFormat: 'fbx',
    defaultRotationY: 0,
    textures: {
      base: 'models/textures/rp1-base.jpg',
      normal: 'models/textures/rp1-normal.jpg',
      roughness: 'models/textures/rp1-roughness.jpg',
      metallic: 'models/textures/rp1-metallic.jpg',
      logo: 'models/textures/logo-decal.png'
    },
    fit: {
      img: 'assets/images/p1-side.png',
      headline: 'Ergonomic Dual-Strap Backpack Fit',
      text: 'Contoured padded shoulder straps with Matte Black adjusters sit smoothly over daily outfits or raincoats.'
    }
  },
  crossbody: {
    id: 'crossbody',
    indexLabel: 'THE RAINPACK / 02',
    modelTitle: 'MODEL 2. CROSSBODY STYLE',
    name: 'RAINPACK Drawstring Crossbody',
    modelUrl: 'models/rainpack2.fbx',
    bundleScript: 'models/rainpack2-bundle.js',
    modelFormat: 'fbx',
    defaultRotationY: 0,
    textures: {
      base: 'models/textures/rp2-base.jpg',
      normal: 'models/textures/rp2-normal.jpg',
      orm: 'models/textures/rp2-orm.jpg',
      logo: 'models/textures/logo-decal.png'
    },
    fit: {
      img: 'assets/images/p2-angle.png',
      headline: 'Versatile Crossbody & Sling Fit',
      text: 'Wide woven Storm Navy webbing with heavy-duty Matte Black D-rings adapts effortlessly for crossbody or shoulder wear.'
    }
  }
};
