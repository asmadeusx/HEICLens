export namespace main {
	
	export class OpenResult {
	    imageUrl: string;
	    name: string;
	    prev: string;
	    next: string;
	    index: number;
	    total: number;
	
	    static createFrom(source: any = {}) {
	        return new OpenResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.imageUrl = source["imageUrl"];
	        this.name = source["name"];
	        this.prev = source["prev"];
	        this.next = source["next"];
	        this.index = source["index"];
	        this.total = source["total"];
	    }
	}
	export class UpdateInfo {
	    hasUpdate: boolean;
	    latest: string;
	    downloadUrl: string;
	    notes: string;
	
	    static createFrom(source: any = {}) {
	        return new UpdateInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.hasUpdate = source["hasUpdate"];
	        this.latest = source["latest"];
	        this.downloadUrl = source["downloadUrl"];
	        this.notes = source["notes"];
	    }
	}
	export class VersionInfo {
	    version: string;
	    commit: string;
	    date: string;
	
	    static createFrom(source: any = {}) {
	        return new VersionInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.version = source["version"];
	        this.commit = source["commit"];
	        this.date = source["date"];
	    }
	}

}

