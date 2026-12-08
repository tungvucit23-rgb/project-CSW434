import express from "express";
import cors from "cors";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import { config } from "./config.js";
import { auth } from "./auth.js";
import { HttpError } from "./utils.js";
import { errorHandler, notFound } from "./http/errors.js";
import { systemRoutes } from "./routes/system.js";
import { authRoutes, publicAuthRoutes } from "./routes/auth.js";
import { catalogueRoutes } from "./routes/catalogue.js";
import { groupRoutes } from "./routes/groups.js";
import { collaborationRoutes } from "./routes/collaboration.js";
import { planRoutes } from "./routes/plans.js";
import { personalRoutes } from "./routes/personal.js";
import { membershipRoutes } from './routes/membership.js';
import { pushRoutes } from './push.js';
import { weatherRoutes } from "./routes/weather.js";
import { placeFeedbackRoutes } from "./routes/place-feedback.js";
import { resolve } from 'node:path';
export { validateCommentTarget } from "./routes/collaboration.js";

export const app = express();
app.disable("x-powered-by");
app.use(helmet());
app.use(
  cors({
    origin: (origin, cb) => {
      if (!origin || config.corsOrigins.includes(origin)) cb(null, true);
      else cb(new HttpError(403, "Nguồn truy cập chưa được cho phép."));
    },
  }),
);
app.use(express.json({ limit: "128kb" }));
app.use(
  "/api",
  rateLimit({
    windowMs: 60000,
    limit: 300,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "Thao tác quá nhanh. Hãy thử lại sau." },
  }),
);

const api = express.Router();
// Only the isolated local demo exposes its three licensed, cached catalogue JPEGs.
// Public image requests carry no auth header; the directory contains no user data.
if(process.env.DEMO_DATASET==='DEMO_RICH'&&config.allowDemo&&config.firebase.projectId==='demo-di-chung-ldplayer'&&config.firebase.firestoreEmulatorHost==='127.0.0.1:18420')
  app.use('/api/demo-rich/photos',express.static(resolve(import.meta.dirname,'../../../artifacts/demo-rich/photos'),{index:false,dotfiles:'deny',maxAge:'1d'}));
app.use("/api", api);
// Public routes first: everything mounted after `auth` requires a valid Bearer token.
api.use(systemRoutes);
api.use(publicAuthRoutes);
api.use(auth);
api.use(authRoutes);
api.use(catalogueRoutes);
api.use(groupRoutes);
api.use(collaborationRoutes);
api.use(placeFeedbackRoutes);
api.use(planRoutes);
api.use(personalRoutes);
api.use(membershipRoutes);
api.use(pushRoutes);
api.use(weatherRoutes);

app.use(notFound);
app.use(errorHandler);
