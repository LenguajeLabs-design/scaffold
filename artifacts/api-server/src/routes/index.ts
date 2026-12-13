import { Router, type IRouter } from "express";
import healthRouter from "./health";
import lessonPlanRouter from "./lesson-plan";
import classroomCopilotRouter from "./classroom-copilot";

import accessRouter from "./access";
import accountRouter from "./account";
import unitsRouter from "./units";
import adminRouter from "./admin";
import eventsRouter from "./events";
import homeLanguageRouter from "./home-language";
import pathwayRouter from "./pathway";
import sharesRouter from "./shares";

const router: IRouter = Router();

router.use(healthRouter);
router.use(accessRouter);
router.use(accountRouter);
router.use(unitsRouter);
router.use(sharesRouter);
router.use(adminRouter);
router.use(eventsRouter);
router.use(lessonPlanRouter);
router.use(classroomCopilotRouter);
router.use(homeLanguageRouter);
router.use(pathwayRouter);

export default router;
