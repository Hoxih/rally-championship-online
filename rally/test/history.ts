// Diagnostic only. Print just the stage indices and clocks in local player rows.
import { readFileSync } from 'node:fs'
import { arcadeHistory, clock } from '../public/data.js'
const path=process.argv[2]
if(!path)throw Error('Pass a local hst.dat path')
const bytes=new Uint8Array(readFileSync(path))
for(const {course,timeMs} of arcadeHistory(bytes.buffer))console.log(course,clock(timeMs))
