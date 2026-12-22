import crypto from "crypto";

import axios from "axios";
import { verifyCredential } from "did-jwt-vc";
import { Resolver } from "did-resolver";
import { getResolver } from "web-did-resolver"


import { badgeDataRetryConfig, openbadgeVerifyRetryConfig, resolveDIDRetryConfig } from "@/configs/retry";
import {loggerError, loggerWarn, loggerInfo, loggerDebug } from "@/lib/logger";
import { requestVerifier } from "@/lib/openBadgeVerifier";
import { retryRequest, retryRequestForBadgeVerify } from "@/lib/retryRequest";
import { isLearner, saveSubmission, Tenant } from "@/lib/tenantDb";

import type { NextApiRequest, NextApiResponse } from "next";

const Through = require("stream").PassThrough;
const { setTimeout } = require('timers/promises');

const pngitxt = require("png-itxt");


const retStatusInit = {
  fail: false,
  status_code: null,
  reason_code: null,
  reason_msg: null,
}

//デバッグ用データ
//const debugData = {
//  inputJwt: null,
//  privateKey: null,
//  publicKey: null,
//  skipCheckVcExp: false,
//  skipCheckVcSign: false,
//  skipCheckBadgeEMailSalt: false,
//  skipCheckBadgeMetaData: false,
//} as const;

//<---- API ウォレットからのバッジ提出（テナントの受け口 /t/[key]/api/v1/submission_badge から呼ぶ） ---->

export async function handleSubmissionBadge(req: NextApiRequest, res: NextApiResponse, tenant: Tenant) {

  const { user_id, user_email, badge_vc } = req.body;
  const userID: string = user_id;
  const userEMail: string = user_email;
  let vcJwt: string = badge_vc;

  let retStatus = {... retStatusInit};
  let resBadge = {badge: null};

  // for-debug
  //await createDebugData_1();
  //if(debugData.inputJwt != null)
  //{
  //  vcJwt = debugData.inputJwt;
  //}

  try {
    retStatus = await submissionBadgeProc(tenant.tenantId, userID, userEMail, vcJwt, resBadge);
  }
  catch(exp) {
    loggerError(`ERROR: API submission_badge: Unknown exception.`);
    loggerError(exp);
    retStatus  = {
      fail: true,
      status_code: 500,
      reason_code: 200,
      reason_msg: 'Submission API, server error.',
    }
  }

  if(retStatus.fail == true) {
    if(retStatus.status_code == null) {
      retStatus.status_code = 500
    }

    if(retStatus.reason_code == null) {
      retStatus.reason_code = 200;
    }

    if(retStatus.reason_msg == null) {
      retStatus.reason_msg = "server error";
    }
  }
  else {
    if(retStatus.status_code == null) {
      retStatus.status_code = 200
    }

    if(retStatus.reason_code == null) {
      retStatus.reason_code = 0;
    }

    if(retStatus.reason_msg == null) {
      retStatus.reason_msg = "success";
    }
  }

  if(retStatus.reason_code == 0) {
    loggerInfo(`API submission_badge: Success. tenant=${tenant.tenantKey} ID=${userID}, Email=${userEMail} ` +
        `badgeName=${resBadge.badge != null && resBadge.badge.name != null ? resBadge.badge.name : ""}`);
  }
  else {
    loggerError(`Error: API submission_badge: result Error. tenant=${tenant.tenantKey} status=${retStatus.status_code}, reason=${retStatus.reason_code}, msg=${retStatus.reason_msg}`);
  }

  res.status(retStatus.status_code).json({reason_code: retStatus.reason_code, reason_msg: retStatus.reason_msg});
  return;
}

//<---- バッジ提出受け入れ処理 ---->

async function submissionBadgeProc(tenantId: number, userID, userEMail: string, vcJwt: string, resBadge)
{
  //入力パラメータチェック
  let { retStatus, vcHeader, vcPayload } = await checkInputParam(tenantId, userID, userEMail, vcJwt);

  if(retStatus.fail == true) {
    return retStatus;
  }

  //VC署名チェック
  retStatus = await checkValidationVc(vcHeader, vcPayload, vcJwt);
  if(retStatus.fail == true) {
    return retStatus;
  }

  //VCデータパース
  let vcSubEMail;   //VC内, OpenBadge対象EMail, OpenBadge検証に使用
  let vcPhoto;      //VC内, OpenBadge画像データ, iTxt領域にメタデータを含む
  let vcExp;        //VC有効期限

  try {
    loggerDebug("API submission_badge: VCJWT exp date = " + new Date(vcPayload.exp * 1000));
    loggerDebug("API submission_badge: VCJWT iat date = " + new Date(vcPayload.iat * 1000));
  }
  catch(exp) {
    //no act
  }

  try {
    vcSubEMail = vcPayload.vc.credentialSubject.email;
    vcExp = vcPayload.exp;
    vcPhoto = vcPayload.vc.credentialSubject.photo;
  }
  catch(exp) {
    loggerError(`ERROR: API submission_badge: VC data parse Error, not exist data Exception.`);
    loggerError(exp);
  }

  if(vcSubEMail == null) {
    return { fail:true, status_code:400, reason_code:103, reason_msg:"no exist data, JWT Payload: vc.credentialSubject.email" };
  }
  if(vcPhoto == null) {
    return { fail:true, status_code:400, reason_code:103, reason_msg:"no exist data, JWT Payload: vc.credentialSubject.photo" };
  }
  if(vcExp == null) {
    return { fail:true, status_code:400, reason_code:103, reason_msg:"no exist data, JWT Payload: exp" };
  }

  //現在時刻取得
  const JST_OFFSET = 9 * 60 * 60 * 1000; // 9 hours in milliseconds
  let nowTime = new Date();
  let nowTimeJst =  new Date(nowTime.getTime() + JST_OFFSET);

  //有効期限チェック
  try {
    let expTime = new Date(vcExp * 1000);
    if(expTime < nowTime) {
      loggerError(`ERROR: API submission_badge: VC expire time is over, exp:${expTime}, now:${nowTime}`);

      //if(debugData.skipCheckVcExp == false)
      {
        return { fail:true, status_code:400, reason_code:103, reason_msg:"VC expire time is over." };
      }
    }
  }
  catch(exp) {
    loggerError(`ERROR: API submission_badge: VC expire time is unknown.`);
    loggerError(exp);
    return { fail:true, status_code:400, reason_code:102, reason_msg:"VC expire time is unknown." };
  }

  //バッジデータパース
  const {ret: badgeMetaData, err: errBadgeMetaData} = await extractOpenBadgeMetadataFromImage(vcPhoto);
  if(badgeMetaData == false) {
    retStatus.fail = true;
    retStatus.status_code = 400;
    retStatus.reason_code = 102;
    retStatus.reason_msg = errBadgeMetaData;
    return retStatus;
  }

  let badgeName;
  let badgeClass;
  let badgeIssName;
  let badgeDescription;

  try {
    let badge = badgeMetaData.badge;
    resBadge.badge = badge;

    if(typeof(badgeMetaData.badge) === 'string' && badgeMetaData.badge.startsWith('http')) {
      //Badge情報をメタデータ埋め込みURLから取得
      await retryRequest(() => {
        return axios.get<any>(badgeMetaData.badge)
          .then((resp) => {
            loggerDebug(resp.data);
            badge = resp.data;
          });
      }, badgeDataRetryConfig)
    }

    badgeName =  badge.name;
    badgeClass = badge.criteria.id;
    badgeDescription = badge.description;

    if(typeof(badge.issuer) === 'string' && badge.issuer.startsWith('http')) {
      //Issure情報をメタデータ埋め込みURLから取得
      await retryRequest(() => {
        return axios.get<any>(badge.issuer)
          .then((resp) => {
            loggerDebug(resp.data);
            badge.issuer = resp.data;
          });
      }, badgeDataRetryConfig)
    }

    badgeIssName = badge.issuer.name;
  }
  catch(exp) {
    loggerError(`ERROR: API submission_badge: badge data parse Error, not exist data Exception.`);
    loggerError(exp);
  }

  if(badgeName == null) {
    return { fail:true, status_code:400, reason_code:102, reason_msg:"no exist data, OpenBadge meta data: badge.name" };
  }
  if(badgeClass == null) {
    return { fail:true, status_code:400, reason_code:102, reason_msg:"no exist data, OpenBadge meta data: badge.issuer.criteria.id" };
  }
  if(badgeIssName == null) {
    return { fail:true, status_code:400, reason_code:102, reason_msg:"no exist data, OpenBadge meta data: badge.issuer.name" };
  }

  //バッジ有効検証チェック
  const {result: validateOBResult, msg: validateOBMsg } = await validateOpenBadge(vcSubEMail, badgeMetaData);
  if(validateOBResult == false) {
    retStatus.fail = true;
    retStatus.status_code = 400;
    retStatus.reason_code = 102;
    retStatus.reason_msg = validateOBMsg;
    return retStatus;
  }

  let issuedOnTime;
  try{
    issuedOnTime = new Date(badgeMetaData.issuedOn);

    loggerDebug(badgeMetaData.issuedOn);
    loggerDebug(issuedOnTime);
  }
  catch(exp) { // no act
  }

  //DB登録
  let newDbData;
  try {
    // 同じ人の同じバッジの前の提出を消して保存する（どちらも提出先のテナントの中だけ）
    newDbData = await saveSubmission(tenantId, {
      userID: userID,
      userEMail: userEMail,
      submittedAt: nowTimeJst,
      badgeName: badgeName,
      badgeClassId: badgeClass,
      badgeEMail: vcSubEMail,
      badgeIssuerName: badgeIssName,
      badgeDescription: badgeDescription,
      badgeIssuedOn: issuedOnTime,
      badgeData: Buffer.from(vcPhoto, "base64"),
    });
  }
  catch(exp) {
    loggerError(`ERROR: API submission_badge: DB insert exception, to SubmittedBadges table`);
    loggerError(exp);
  }

  if(newDbData === "tenant_not_accepting") {
    // 検証の間に、テナントが使わない・完全に削除になった。入口で断るときと同じ応答にする
    loggerWarn("API submission_badge: rejected, tenant not accepting at save.");
    retStatus.fail = true;
    retStatus.status_code = 400;
    retStatus.reason_code = 100;
    retStatus.reason_msg = "Error, submission is not accepted.";
    return retStatus;
  }

  if(newDbData == null) {
    loggerError(`ERROR: API submission_badge: DB insert fail, to SubmittedBadges table`);

    retStatus.fail = true;
    retStatus.status_code = 500;
    retStatus.reason_code = 200;
    retStatus.reason_msg = 'Server Error, DB data insert fail.';
    return retStatus;
  }

  //成功応答
  retStatus.status_code = 200;
  retStatus.reason_code = 0;
  retStatus.reason_msg = 'success';
  return retStatus;
}

//<---- 入力パラメータチェック・BASE64デコード ---->

async function checkInputParam(tenantId: number, userID: string, userEMail: string, vcJwt: string)
{
  let retStatus = {... retStatusInit};
  let retParam = {
    retStatus: retStatus,
    vcHeader: null,
    vcPayload: null,
  };

   //パラメータ存在チェック
   if(userID == null || userID == '') {
     retStatus.fail = true;
     retStatus.status_code = 400;
     retStatus.reason_code = 100;
     retStatus.reason_msg = 'Error, Param user_id is none.';
     return retParam;
   }

  //パラメータ存在チェック
  if(userEMail == null || userEMail == '') {
    retStatus.fail = true;
    retStatus.status_code = 400;
    retStatus.reason_code = 100;
    retStatus.reason_msg = 'Error, Param user_email is none.';
    return retParam;
  }

  //パラメータ存在チェック
  if(vcJwt == null  || vcJwt == '') {
    retStatus.fail = true;
    retStatus.status_code = 400;
    retStatus.reason_code = 100;
    retStatus.reason_msg = 'Error, Param badge_vc is none.';
    return retParam;
  }

  //提出ID存在チェック（提出先のテナントの学習者一覧で判定する）
  const findID = await isLearner(tenantId, userID);

  if(!findID){
    retStatus.fail = true;
    retStatus.status_code = 400;
    retStatus.reason_code = 101;
    retStatus.reason_msg = 'Error, unknown user_id.';
    return retParam;
  };

  //JWT分割
  const jwtSeparate = vcJwt.split('.');
  if((jwtSeparate.length != 3) ||
     (jwtSeparate[0] == null) ||
     (jwtSeparate[1] == null) ||
     (jwtSeparate[2] == null))
  {
    retStatus.fail = true;
    retStatus.status_code = 400;
    retStatus.reason_code = 103;
    retStatus.reason_msg = 'Error, jwt format, bad block separate.';
    return retParam;
  }

  const [ jwtHeaderBase64, jwtPayloadBase64, ] = jwtSeparate;

  //BASE64デコード
  let vcHeaderStr  = null;
  let vcPayloadStr = null;

  try {
    vcHeaderStr = base64url.decode(jwtHeaderBase64);
    vcPayloadStr = base64url.decode(jwtPayloadBase64);
  } catch (exceptionVar) {
    retStatus.fail = true;
    retStatus.status_code = 400;
    retStatus.reason_code = 103;
    retStatus.reason_msg = 'Error, jwt format, cannot base64 decode.';

    loggerError("ERROR: API submission_badge, jwt format, cannot base64 decode.");
    loggerError(exceptionVar);
    return retParam;
  };

  //JSONコードにパース
  let vcHeader = null;
  let vcPayload = null;

  try {
    vcHeader = JSON.parse(vcHeaderStr);
    vcPayload = JSON.parse(vcPayloadStr);
  } catch (exceptionVar) {
    retStatus.fail = true;
    retStatus.status_code = 400;
    retStatus.reason_code = 103;
    retStatus.reason_msg = 'Error, jwt format, cannot parse to json data.';

    loggerError("ERROR: API submission_badge, jwt format, cannot to json data. ");
    loggerError(exceptionVar);
    return retParam;
  };

  //パラメータチェック・パース完了
  retParam = {
    retStatus,
    vcHeader,
    vcPayload,
  };

  return retParam;
}

//<---- ヘッダを参照してDid Documentとresolverを返す ---->

async function resolveDid(vcHeader) {
  let didDoc;
  const webResolver = getResolver()
  const resolver = new Resolver(webResolver)
  const kid = vcHeader.kid;
  
  try{
    didDoc = await retryRequest(() => {
      return resolver.resolve(kid)
    }, resolveDIDRetryConfig)
  } catch(exp) {
    loggerWarn('WARN, did:web resolve fail, header.kid=' + kid);
  }

  if(didDoc == null) {
    loggerError('ERROR, did:web resolve fail, retry out, header.kid=' + kid);
  }

  loggerDebug(JSON.stringify(didDoc));
  return { didDoc, resolver };
}

//<---- VC署名チェック ---->

async function checkValidationVc(vcHeader, vcPayload, vcJwt)
{
  let retStatus = {... retStatusInit};

  //if(debugData.skipCheckVcSign == true)
  //{
  //  return retStatus;
  //}

  const { didDoc, resolver } = await resolveDid(vcHeader)

  if(didDoc == null || resolver == null) {
    retStatus.fail = true;
    retStatus.status_code = 400;
    retStatus.reason_code = 103;
    retStatus.reason_msg = 'Error, cannot resolve did.';
    return retStatus;
  }
  
  //VC署名検証
  let verifyRet = false;
  try {
    const result = await verifyCredential(vcJwt, resolver)
    verifyRet = result.verified;
  } catch (exceptionVar) {
    loggerError("ERROR: API submission_badge, vefiry Jws check Exception.");
    loggerError(exceptionVar?.message);
  };

  if(verifyRet == false) {
    retStatus.fail = true;
    retStatus.status_code = 400;
    retStatus.reason_code = 103;
    retStatus.reason_msg = 'Error, VC signature check NG.';
    return retStatus;
  }

  return retStatus;
}



//BASE64エンコード・デコード
const base64url = {
  encode: (unencoded) => {
    return Buffer.from(unencoded).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  },
  decode: (encoded) => {
    encoded = encoded.replace(/-/g, "+").replace(/_/g, "/");
    while (encoded.length % 4) {
      encoded += "=";
    }
    return Buffer.from(encoded, "base64").toString("utf8");
  },

  decodeToBuffer: (encoded) => {
    encoded = encoded.replace(/-/g, "+").replace(/_/g, "/");
    while (encoded.length % 4) {
      encoded += "=";
    }
    return Buffer.from(encoded, "base64");
  },
};

//<---- OpenBadge画像データからiTxtデータを取得 ---->

export const extractOpenBadgeMetadataFromImage = async (imageString: string) => {
  let ret = null;
  let retErr = null;

  const file = Buffer.from(imageString, "base64");
  const getITxt = new Promise<any>(function (resolve, reject) {
    const start = new Through();
    start.pipe(
      pngitxt.get("openbadges", function (err: any, data: any) {

        loggerDebug(data);

        if (err) {
          err = true;
          reject(err);
        }

        try {
          ret = JSON.parse(data.value);
          resolve(ret);
        }
        catch(exp) {
          retErr = 'PNG iTxt data cannot get. (no data, or parse error)';
          loggerError("ERROR: submission_badge, PNG iTxt data cannot get. (no data, or parse error)");
          loggerError(exp);
          reject(err);
        }
      })
    );
    start.write(file);
  });

  //iTxt取得操作時に例外発生した場合
  //awaitが完結しないケースがあるためタイムアウト時間を設ける
  const controller = new AbortController();
  const timeout = setTimeout(5000, null, { signal: controller.signal });
  try {
    await Promise.race([getITxt, timeout]);
  }
  catch(exp) {
    loggerError("ERROR: submission_badge, PNG iTxt data cannot get.");
    loggerError(exp);
    if(retErr == null) {
      retErr = 'PNG iTxt data cannot get.';
    }
  }
  controller.abort();

  if(ret == null && retErr == null) {
    return { ret: null, err: 'PNG iTxt data cannot get. (timeout, this data is PNG ?)'};
  }

  return { ret, err: retErr };
};

//<---- OpenBadge 検証 ---->

export const validateOpenBadge = async (
  email: string,
  openBadgeMetadata: any
) => {
  const identity = openBadgeMetadata?.recipient?.identity;
  if (typeof identity !== "string") {
    loggerError(`ERROR: API submission_badge: OpenBadge meta data has no recipient identity.`);
    return { result: false, msg: "no exist data, OpenBadge meta data: recipient.identity" };
  }

  const [, expectedEmailHash] = identity.split("$");
  const salt = openBadgeMetadata.recipient.salt;
  let saltVal = salt === null || salt === undefined ? "" : salt;
  loggerDebug("saltVal=" + saltVal);
  const inputEmailHash = crypto
    .createHash("sha256")
    .update(email + saltVal)
    .digest("hex");

  if (inputEmailHash !== expectedEmailHash) {
    loggerError(`ERROR: API submission_badge: email and salt unmatch, email=${email}, salt=${saltVal}`);

    let msg = `Error, validateOpenBadge, email and salt unmatch, email=${email}, salt=${saltVal}`;
    //if(debugData.skipCheckBadgeEMailSalt == false)
    {
      return { result: false, msg: msg };
    }
  }


  const verifierUrl = process.env.openbadge_verifier_url;
  if (!verifierUrl) {
    loggerError(`ERROR: API submission_badge: openbadge_verifier_url is not set.`);
    return { result: false, msg: "OpenBadge verification temporarily unavailable: verifier is not configured" };
  }

  const verified = await retryRequestForBadgeVerify(
    () => requestVerifier(verifierUrl, openBadgeMetadata),
    (r) => r.status === "unavailable",
    openbadgeVerifyRetryConfig,
  );

  if (verified.status === "valid") {
    return { result: true, msg: "validateOpenBadge success" };
  }
  if (verified.status === "unavailable") {
    // 検証サービスや発行元に接続できないなど、一時的な理由で検証できなかった。
    // 応答は従来どおり 400・102 とし、reason_msg でバッジ不正と区別する。
    loggerError(`ERROR: API submission_badge: OpenBadge verification unavailable: ${verified.reason}`);
    return { result: false, msg: "OpenBadge verification temporarily unavailable" };
  }
  loggerError(`ERROR: API submission_badge: OpenBadge verification failed: ${verified.reason}`);
  return { result: false, msg: "OpenBadge verification failed" };
}
