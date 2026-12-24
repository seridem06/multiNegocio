// frontend/store-firebase.js — datos reales en Firestore, separados por usuario
import {
  getFirestore, collection, addDoc, getDocs, doc, updateDoc, deleteDoc,
  query, where, serverTimestamp, writeBatch
} from "https://www.gstatic.com/firebasejs/10.7.0/firebase-firestore.js";
import { app } from "./firebase-config.js";
import { auth } from "./auth.js";

const db = getFirestore(app);
const col = nombre => collection(db, `usuarios/${auth.currentUser.uid}/${nombre}`);
const ref = (nombre, id) => doc(db, `usuarios/${auth.currentUser.uid}/${nombre}`, id);
const LOTE = 450; // Firestore admite hasta 500 operaciones por lote

const datosDe = negocio => getDocs(query(col('datos'), where('negocio', '==', negocio)));

export const store = {
  async listSchemas() {
    const snap = await getDocs(col('esquemas'));
    return snap.docs.map(d => ({ ...d.data(), id: d.id }));
  },
  async createSchema(schema) {
    const r = await addDoc(col('esquemas'), { ...schema, createdAt: serverTimestamp() });
    return { ...schema, id: r.id };
  },
  async updateSchema(id, cambios) {
    await updateDoc(ref('esquemas', id), { ...cambios, updatedAt: serverTimestamp() });
  },
  // Borra los registros y al final el negocio: si algo falla, se puede reintentar.
  async deleteSchema(schema) {
    const refs = (await datosDe(schema.nombre)).docs.map(d => d.ref);
    for (let i = 0; i < refs.length; i += LOTE) {
      const lote = writeBatch(db);
      refs.slice(i, i + LOTE).forEach(r => lote.delete(r));
      await lote.commit();
    }
    await deleteDoc(ref('esquemas', schema.id));
  },
  async listRecords(negocio) {
    return (await datosDe(negocio)).docs.map(d => ({ id: d.id, contenido: d.data().contenido || {} }));
  },
  async createRecords(negocio, contenidos) {
    for (let i = 0; i < contenidos.length; i += LOTE) {
      const lote = writeBatch(db);
      contenidos.slice(i, i + LOTE).forEach(contenido =>
        lote.set(doc(col('datos')), { negocio, contenido, createdAt: serverTimestamp() }));
      await lote.commit();
    }
  },
  async updateRecord(id, contenido) {
    await updateDoc(ref('datos', id), { contenido, updatedAt: serverTimestamp() });
  },
  async deleteRecord(id) {
    await deleteDoc(ref('datos', id));
  }
};
