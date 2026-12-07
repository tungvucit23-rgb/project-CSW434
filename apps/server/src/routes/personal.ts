import { Router } from 'express';
import { z } from 'zod';
import { composePersonal, getPersonal, listPersonal, personalInput, writePersonal } from '../personal.js';
import { route } from '../utils.js';
import { expensiveLimit } from '../http/limits.js';
export const personalRoutes = Router();
const path = '/personal-itineraries';
const revision = z.number().int().positive();
const pid = (s: unknown) => z.uuid().parse(s);
personalRoutes.get(path, route(async (req,res) => { res.json(await listPersonal(req.userId)); }));
personalRoutes.get(path+'/:id', route(async (req,res) => { res.json(await getPersonal(req.userId,pid(req.params.id))); }));
personalRoutes.post(path+'/generate', expensiveLimit, route(async (req,res) => {
  const draft = await composePersonal(personalInput.parse(req.body),req.userId,true);
  res.status(201).json(await writePersonal(req.userId,null,0,draft));
}));
personalRoutes.post(path, route(async (req,res) => {
  const draft = await composePersonal(personalInput.parse(req.body),req.userId,false);
  res.status(201).json(await writePersonal(req.userId,null,0,draft));
}));
personalRoutes.put(path+'/:id', route(async (req,res) => {
  const key = pid(req.params.id);
  await getPersonal(req.userId,key);
  const data = personalInput.extend({ expectedRevision:revision }).parse(req.body);
  const draft = await composePersonal(personalInput.parse(data),req.userId,false);
  res.json(await writePersonal(req.userId,key,data.expectedRevision,draft));
}));
personalRoutes.delete(path+'/:id', route(async (req,res) => {
  await writePersonal(req.userId,pid(req.params.id),revision.parse(req.body.expectedRevision),null);
  res.sendStatus(204);
}));
