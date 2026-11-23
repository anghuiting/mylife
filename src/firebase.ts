import { initializeApp } from 'firebase/app'
import { getAuth } from 'firebase/auth'
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager } from 'firebase/firestore'

// 这段配置本来就设计成放在网页代码里；数据靠 firestore.rules 里的规则保护
const config = {
  apiKey: 'AIzaSyAJ-jbYsHgMMJ3gSOkGRRaXvDgt2fQeJXo',
  authDomain: 'mylife-6cf76.firebaseapp.com',
  projectId: 'mylife-6cf76',
  storageBucket: 'mylife-6cf76.firebasestorage.app',
  messagingSenderId: '897266156800',
  appId: '1:897266156800:web:e52c50cb5005e4d91fdfe5',
}

const app = initializeApp(config)
export const auth = getAuth(app)
// 数据缓存在本机：没网也能看、能改，联网后自动同步
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
})
